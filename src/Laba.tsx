import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import App from './App'
import { AuthForm, Frame, LabCards, Link, ProfileFields, profileValues } from './AccountUI'
import type { StartPage } from './AccountUI'
import {
  acceptInvite, activeUser, createLab, issueInvite, login, pendingInvitation, persist,
  readDirectory, register, saveProfile, spaceFor, spacesFor, startScreen,
} from './accounts'
import type { Directory, Invite } from './accounts'

type Page = StartPage | 'archive'
type Route = { page: Page; labId?: string; code?: string; notice?: string; existing?: boolean }
type Change = (next: Directory) => Route
export type Actions = {
  change: (action: Change, onError?: (message: string) => void) => boolean
  go: (route: Route) => void
  open: (id: string) => void
  logout: () => void
}

function boot() {
  try { return readDirectory() } catch { return null }
}

export default function Laba() {
  const [data, setData] = useState(boot)
  const [route, setRoute] = useState<Route>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!data || route) return
    const timer = setTimeout(() => setRoute(startScreen(data)), 1050)
    return () => clearTimeout(timer)
  }, [data, route])

  if (!data) return <main className="launch"><strong>LABA</strong><p>이 PC의 계정 정보를 불러오지 못했습니다.</p>
    <button className="button" onClick={() => setData(boot())}>다시 시도</button></main>
  if (!route) return <main className="launch" role="status"><strong>LABA</strong><span>랩 어시스턴트</span></main>

  function go(target: Route) {
    setError('')
    setRoute(target)
  }

  function commit(next: Directory, target: Route) {
    persist(next)
    setData(next)
    go(target)
  }

  function change(action: Change, onError: (message: string) => void = setError) {
    try {
      const next = structuredClone(data!)
      commit(next, action(next))
      return true
    } catch (err) {
      onError(err instanceof Error ? err.message : '변경사항을 저장하지 못했습니다.')
      return false
    }
  }

  const actions: Actions = {
    change, go,
    open: id => change(next => {
      const { member } = spaceFor(next, id)
      activeUser(next).lastLab = id
      return { page: member.needsProfile ? 'profile' : 'archive', labId: id }
    }),
    logout: () => change(next => { delete next.session; return { page: 'login' } }),
  }

  if (route.page === 'signup' || route.page === 'login') {
    const signup = route.page === 'signup'
    return <Frame page={route.page}>
      <AuthForm key={route.page} signup={signup} changePage={() => go({ page: signup ? 'login' : 'signup' })}
        submit={async (email, password, name) => {
          const next = structuredClone(data)
          if (signup) await register(next, email, name, password)
          else await login(next, email, password)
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
    <LabForm key={route.page + (route.labId ?? pendingInvitation(data)?.id ?? '')} data={data} route={route} actions={actions} error={error}/>
  </Frame>
}

function LabForm({ data, route, actions, error }: {
  data: Directory; route: Route; actions: Actions; error: string
}) {
  const user = activeUser(data)
  const spaces = spacesFor(data)
  const { go, change, open, logout } = actions
  const { page, labId, code } = route
  const current = spaces.find(s => s.lab.id === labId)
  const [selected, setSelected] = useState(() => spaces.find(s => s.lab.id === user.lastLab)?.lab.id ?? spaces[0]?.lab.id ?? '')
  const [role, setRole] = useState<Invite['role']>('구성원')
  const [copy, setCopy] = useState('')
  const [pending] = useState(() => pendingInvitation(data))
  const back = () => go({ page: spaces.length ? 'select' : 'first' })
  const backLink = <Link onClick={back}>{spaces.length ? '연구실 선택으로 돌아가기' : '첫 시작으로 돌아가기'}</Link>
  const action = (label: string, extra?: ReactNode) => <div className="entry-actions">
    {error && <p className="entry-error" role="alert">{error}</p>}
    <button className="entry-btn">{label}</button>{extra}
  </div>

  function proceed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '')
    switch (page) {
      case 'first': return go({ page: 'create' })
      case 'select': return open(selected)
      case 'create': return change(next => ({ page: 'invite', labId: createLab(next, field('lab'), field('institution')) }))
      case 'invite': return change(next => {
        issueInvite(next, labId!, role, field('email'))
        return { page: 'archive', labId, notice: '초대를 등록했습니다. 이 PC에서 초대받은 이메일로 로그인하면 확인할 수 있습니다.' }
      })
      case 'share': {
        const text = field('code')
        void navigator.clipboard.writeText(text).then(() => setCopy('코드를 복사했습니다.'),
          () => setCopy('코드를 선택한 뒤 직접 복사해 주세요.'))
        return
      }
      case 'join': return change(next => ({ page: 'profile', labId: acceptInvite(next, { code: field('code') }) }))
      case 'accept': return change(next => ({ page: 'profile', labId: acceptInvite(next, { emailId: pending!.id }) }))
      case 'profile': return change(next => {
        saveProfile(next, labId!, profileValues(form))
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
    case 'accept': {
      const lab = data.labs.find(l => l.id === pending?.labId)!
      content = <>
        <h1>이메일 초대 확인</h1>
        <div className="entry-summary"><strong>{lab.name}</strong><p>{user.email} · {pending!.role}</p></div>
        {action('초대 수락하고 열기', <Link subtle onClick={logout}>이메일이 다른가요? 계정 전환</Link>)}
        <Link onClick={() => change(next => {
          next.invites = next.invites.filter(i => i.id !== pending!.id)
          return startScreen(next)
        })}>초대 거절하기</Link>
      </>
      break
    }
    case 'profile':
      content = <>
        <div className="entry-title"><h1>연구실 프로필 입력</h1>
          <p>{current!.lab.name} · {current!.member.role}<br/>{user.email}</p>
        </div>
        <div className="field-stack"><ProfileFields member={current!.member}/></div>
        {action('저장하고 연구실 열기', <p>입력한 정보는 연구실 구성원에게 표시됩니다.</p>)}
        <Link onClick={() => change(next => {
          spaceFor(next, labId!).member.needsProfile = false
          return { page: 'archive', labId }
        })}>나중에 입력하고 연구실 열기</Link>
      </>
      break
    case 'invite':
      content = <>
        <div className="entry-title"><h1>{route.existing ? '구성원 초대' : '연구실 개설 완료'}</h1>
          <p>{current!.lab.name} · 이 PC에서만 초대를 등록하며 메일은 발송되지 않습니다.</p></div>
        <div className="field-stack">
          <label>초대할 이메일<input name="email" type="email" placeholder="name@university.ac.kr" maxLength={254} required/></label>
          <label>초대 권한<select value={role} onChange={e => setRole(e.target.value as Invite['role'])}>
            <option>구성원</option>{current?.member.role === '대표자' && <option>관리자</option>}
          </select></label>
        </div>
        {action(route.existing ? '초대 등록하기' : '초대하고 시작하기', <>
          <Link onClick={() => change(next => {
            const invite = issueInvite(next, labId!, role)
            return { page: 'share', labId, code: invite.code }
          })}>초대 코드 만들기</Link>
          <Link subtle onClick={() => open(labId!)}>{route.existing ? '연구실로 돌아가기' : '나중에 초대하고 시작하기'}</Link>
        </>)}
      </>
      break
    case 'share': {
      const invite = data.invites.find(i => i.labId === labId && i.code === code)!
      const formatted = code!.slice(0, 4) + '-' + code!.slice(4)
      content = <>
        <h1>초대 코드 공유</h1>
        <div className="entry-summary"><strong>{formatted}</strong><input type="hidden" name="code" value={formatted}/>
          <p>{invite.role} 권한 · 7일 유효 · 1회 사용</p></div>
        {action('코드 복사하기', <>
          {copy && <p role="status">{copy}</p>}
          <Link subtle onClick={() => go({ page: 'invite', labId, existing: true })}>이메일로 초대하기</Link>
        </>)}
        <Link onClick={() => open(labId!)}>연구실로 이동하기</Link>
      </>
    }
  }
  return <form className="entry-form" onSubmit={proceed}>{content}</form>
}
