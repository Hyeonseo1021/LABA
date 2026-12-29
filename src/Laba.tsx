import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import App from './App'
import { AuthForm, Frame, LabCards, Link, ProfileFields, profileValues } from './AccountUI'
import type { StartPage } from './AccountUI'
import { activeUser, emptyDirectory, saveDevice, spaceFor, spacesFor, startScreen } from './accounts'
import type { Directory, InviteRole } from './accounts'
import {
  acceptInvite, createInvite, createLab, loadDirectory, login, logout, onSignedOut, saveProfile, setPassword,
} from './server'

type Page = StartPage | 'archive'
type Route = { page: Page; labId?: string; code?: string; role?: InviteRole; notice?: string; existing?: boolean }
type Change = (next: Directory) => Route
export type Actions = {
  /** 이 PC에만 저장하는 설정을 바꾼다. */
  change: (action: Change, onError?: (message: string) => void) => boolean
  /** 서버에 저장한 뒤 최신 소속 정보를 다시 읽는다. 이동할 화면을 돌려주지 않으면 시작 화면을 고른다. */
  run: (work: () => Promise<Route | void>) => Promise<boolean>
  go: (route: Route) => void
  open: (id: string) => void
  logout: () => void
}

const message = (err: unknown, fallback: string) => err instanceof Error ? err.message : fallback

export default function Laba() {
  const [data, setData] = useState<Directory>()
  const [route, setRoute] = useState<Route>()
  const [error, setError] = useState('')
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)

  async function start() {
    setFailure('')
    try {
      const [next] = await Promise.all([loadDirectory(), new Promise(done => setTimeout(done, 1050))])
      commit(next, startScreen(next))
    } catch (err) {
      setFailure(message(err, '계정 정보를 불러오지 못했습니다.'))
    }
  }

  useEffect(() => {
    void start()
    return onSignedOut(() => {
      setData(emptyDirectory())
      go({ page: 'login' })
    })
  }, [])

  if (failure) return <main className="launch"><strong>LABA</strong><p>{failure}</p>
    <button className="button" onClick={() => void start()}>다시 시도</button></main>
  if (!data || !route) return <main className="launch" role="status"><strong>LABA</strong><span>랩 어시스턴트</span></main>

  function go(target: Route) {
    setError('')
    setRoute(target)
  }

  function commit(next: Directory, target: Route) {
    if (next.session && target.labId) activeUser(next).lastLab = target.labId
    saveDevice(next)
    setData(next)
    go(target)
  }

  function change(action: Change, onError: (message: string) => void = setError) {
    try {
      const next = structuredClone(data!)
      commit(next, action(next))
      return true
    } catch (err) {
      onError(message(err, '변경사항을 저장하지 못했습니다.'))
      return false
    }
  }

  async function run(work: () => Promise<Route | void>) {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setError('')
    try {
      const target = await work()
      const next = await loadDirectory()
      commit(next, target ?? startScreen(next))
      return true
    } catch (err) {
      setError(message(err, '변경사항을 저장하지 못했습니다.'))
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const actions: Actions = {
    change, run, go,
    open: id => void run(async () => {
      const { member } = spaceFor(data, id)
      return { page: member.needsProfile ? 'profile' : 'archive', labId: id }
    }),
    logout: () => void logout(),
  }

  if (route.page === 'signup' || route.page === 'login' || route.page === 'reset') {
    const page = route.page
    return <Frame page={page}>
      <AuthForm key={page} page={page} notice={error} changePage={next => go({ page: next })}
        submit={async (email, password, name) => {
          if (page === 'login') await login(email, password)
          else await setPassword(password, name)
          const next = await loadDirectory()
          commit(next, startScreen(next))
        }}/>
    </Frame>
  }

  const user = activeUser(data)
  const spaces = spacesFor(data)
  if (route.page === 'archive') {
    const space = spaceFor(data, route.labId!)
    return <App key={user.id + space.lab.id} user={user} space={space} spaces={spaces} actions={actions}
      notice={route.notice} accountError={error} />
  }

  return <Frame page={route.page}>
    <LabForm key={route.page + (route.labId ?? '')} data={data} route={route} actions={actions} error={error} busy={busy}/>
  </Frame>
}

function LabForm({ data, route, actions, error, busy }: {
  data: Directory; route: Route; actions: Actions; error: string; busy: boolean
}) {
  const user = activeUser(data)
  const spaces = spacesFor(data)
  const { go, run, open, logout } = actions
  const { page, labId, code } = route
  const current = spaces.find(s => s.lab.id === labId)
  const [selected, setSelected] = useState(() => spaces.find(s => s.lab.id === user.lastLab)?.lab.id ?? spaces[0]?.lab.id ?? '')
  const [role, setRole] = useState<InviteRole>('구성원')
  const [copy, setCopy] = useState('')
  const back = () => go({ page: spaces.length ? 'select' : 'first' })
  const backLink = <Link onClick={back}>{spaces.length ? '연구실 선택으로 돌아가기' : '첫 시작으로 돌아가기'}</Link>
  const action = (label: string, extra?: ReactNode) => <div className="entry-actions">
    {error && <p className="entry-error" role="alert">{error}</p>}
    <button className="entry-btn" disabled={busy}>{busy ? '확인 중…' : label}</button>{extra}
  </div>

  function proceed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '')
    switch (page) {
      case 'first': return go({ page: 'create' })
      case 'select': return open(selected)
      case 'create': return void run(async () => ({ page: 'invite', labId: await createLab(field('lab'), field('institution')) }))
      case 'invite': return void run(async () => ({
        page: 'share', labId, role, code: await createInvite(labId!, role),
      }))
      case 'share': {
        const text = field('code')
        void navigator.clipboard.writeText(text).then(() => setCopy('코드를 복사했습니다.'),
          () => setCopy('코드를 선택한 뒤 직접 복사해 주세요.'))
        return
      }
      case 'join': return void run(async () => ({ page: 'profile', labId: await acceptInvite(field('code')) }))
      case 'profile': return void run(async () => {
        await saveProfile(labId!, profileValues(form))
        return { page: 'archive', labId }
      })
    }
  }

  let content: ReactNode
  switch (page) {
    case 'first':
      content = <>
        <h1>참여 중인 연구실이 없습니다</h1>
        {action('관리자로 연구실 만들기', <Link subtle onClick={() => go({ page: 'join' })}>초대 코드로 참여하기</Link>)}
        <div className="entry-links"><p>관리자가 아니라면 초대 코드를 받아 주세요.</p>
          <Link onClick={logout}>다른 계정으로 로그인</Link>
        </div>
      </>
      break
    case 'select':
      content = <>
        <div className="entry-title"><h1>연구실을 선택하세요</h1><p>{user.name}님이 참여 중인 연구실입니다.</p></div>
        <LabCards spaces={spaces} selected={selected} onSelect={setSelected} last={user.lastLab}/>
        {action('연구실 열기')}
        <div className="entry-links">
          <p>소속 연구실이 보이지 않나요?</p>
          <Link onClick={() => go({ page: 'join' })}>초대 코드 입력하기</Link>
          <Link onClick={() => go({ page: 'create' })}>새 연구실 만들기</Link>
          <Link subtle onClick={logout}>다른 계정으로 로그인</Link>
        </div>
      </>
      break
    case 'create':
      content = <>
        <h1>새 연구실 만들기</h1>
        <div className="field-stack">
          <label>연구실 이름<input name="lab" placeholder="연구실 이름을 입력하세요" required maxLength={60}/></label>
          <label>소속 기관<input name="institution" placeholder="소속 기관을 입력하세요" required maxLength={80}/></label>
        </div>
        {action('연구실 만들기')}
        <div className="entry-links"><p>이미 참여 중인 연구실이 있나요?</p>{backLink}</div>
      </>
      break
    case 'join':
      content = <>
        <h1>초대 코드로 참여</h1>
        <div className="field-stack"><label>초대 코드<input name="code" required autoComplete="off" maxLength={12}
          placeholder="초대 코드 8자리" spellCheck={false} className="code-input"/></label></div>
        {action('연구실 참여하기')}{backLink}
      </>
      break
    case 'profile':
      content = <>
        <div className="entry-title"><h1>연구실 프로필 입력</h1>
          <p>{current!.lab.name} · {current!.member.role}<br/>{user.email}</p>
        </div>
        <div className="field-stack"><ProfileFields member={current!.member}/></div>
        {action('저장하고 연구실 열기', <p>입력한 정보는 연구실 구성원에게 표시됩니다.</p>)}
        <Link onClick={() => void run(async () => {
          await saveProfile(labId!, current!.member)
          return { page: 'archive', labId }
        })}>나중에 입력하고 연구실 열기</Link>
      </>
      break
    case 'invite':
      content = <>
        <div className="entry-title">
          <h1>{route.existing ? '구성원 초대' : '연구실 개설 완료'}</h1>
          <p>{current!.lab.name}에 참여할 사람에게 초대 코드를 전달하세요.</p>
        </div>
        <div className="field-stack">
          {current!.member.role === '대표자' && <label>초대 권한
            <select value={role} disabled={busy} onChange={e => setRole(e.target.value as InviteRole)}>
              <option>구성원</option><option>관리자</option>
            </select>
          </label>}
          <div className="entry-summary" aria-live="polite">
            <b>{role}용 · 7일 유효 · {role === '관리자' ? '1회용' : '여러 명 사용 가능'}</b>
            <p>{role === '관리자' ? '먼저 참여한 한 명에게 관리자 권한이 부여됩니다. 개인적으로 전달하세요.'
              : '같은 코드로 여러 명이 구성원으로 참여할 수 있습니다.'}</p>
            <p>새 코드를 만들면 기존 {role}용 코드는 만료됩니다.</p>
          </div>
        </div>
        {action('초대 코드 만들기', <Link subtle onClick={() => open(labId!)}>
          {route.existing ? '연구실로 돌아가기' : '나중에 초대하고 시작하기'}
        </Link>)}
      </>
      break
    case 'share': {
      const formatted = code!.slice(0, 4) + '-' + code!.slice(4)
      content = <>
        <h1>초대 코드 공유</h1>
        <div className="entry-summary"><strong>{formatted}</strong><input type="hidden" name="code" value={formatted}/>
          <p>{current!.lab.name} · {route.role}용 · 7일 유효</p>
          <p>{route.role === '관리자' ? '한 명만 사용할 수 있습니다. 개인적으로 전달하세요.'
            : '여러 명에게 같은 코드를 공유할 수 있습니다.'}</p></div>
        {action('코드 복사하기', <>
          {copy && <p role="status">{copy}</p>}
          <Link subtle onClick={() => go({ page: 'invite', labId, existing: true })}>다른 초대 코드 만들기</Link>
        </>)}
        <Link onClick={() => open(labId!)}>연구실로 이동하기</Link>
      </>
    }
  }
  return <form className="entry-form" onSubmit={proceed}>{content}</form>
}
