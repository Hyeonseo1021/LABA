import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { normalizeEmail, verificationNumber } from './accounts'
import type { Member, Profile, Space } from './accounts'
import { version } from '../package.json'

const headlines = {
  signup: '계정을 만들고\n연구실에 참여하세요',
  login: '연구실 관리 시스템',
  first: '첫 연구실을\n시작해 보세요',
  select: '연구실을 선택하고\n작업을 이어가세요',
  create: '우리 연구실의\n공간을 만드세요',
  invite: '연구실이\n준비되었습니다',
  share: '코드로 구성원을\n초대하세요',
  join: '초대받은 연구실에\n합류하세요',
  accept: '초대받은 연구실에\n참여하세요',
  profile: '연구실 프로필을\n완성해 보세요',
}

export type StartPage = keyof typeof headlines

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="laba-dialog" aria-labelledby="dialog-heading" ref={ref}
    onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="dialog-body">
      <div className="dialog-heading">
        <h2 id="dialog-heading">{title}</h2>
        <button className="flow-link subtle" onClick={close} type="button">닫기</button>
      </div>
      {children}
    </div>
  </dialog>
}

export function Frame({ page, children }: { page: StartPage; children: ReactNode }) {
  const [help, setHelp] = useState<'도움말' | '개인정보처리방침'>()
  return <main className="entry">
    <aside className="entry-intro">
      <div className="wordmark"><strong>LABA</strong><span>랩 어시스턴트</span></div>
      <div className="entry-headline">{headlines[page]}</div>
      <footer>
        <button type="button" onClick={() => setHelp('도움말')}>도움말</button>
        <span>·</span><button type="button" onClick={() => setHelp('개인정보처리방침')}>개인정보처리방침</button>
        <span>·</span><span>LABA v{version}</span>
      </footer>
    </aside>
    <section className="entry-main" aria-label="계정 및 연구실">
      {children}
    </section>
    {help && <Dialog title={help} close={() => setHelp(undefined)}>
      {help === '도움말' ? <>
        <p>이 PC에서 사용할 시연용 이메일과 비밀번호로 계정을 만드세요. 인증번호는 화면에서 확인할 수 있습니다.</p>
        <p>대표자는 연구실을 만든 뒤 이메일 주소나 코드로 초대를 등록할 수 있습니다. 초대는 같은 Windows 사용자 환경에서만 작동합니다.</p>
        <p>다른 연구실에 참여하려면 설정의 계정 정보에서 ‘연구실 전환하기’를 누르세요. 로그아웃도 계정 정보에서 할 수 있습니다.</p>
      </> : <>
        <p>이 시연판은 이메일, 이름, 비밀번호 확인용 해시, 연구실 소속 및 프로필, 초대와 로그인 상태를 이 PC에 저장합니다.</p>
        <p>자료와 계정 정보는 서버로 전송되지 않습니다. 직접 연 외부 링크에는 해당 사이트의 정책이 적용됩니다.</p>
        <p>로그아웃해도 계정과 자료는 PC에 남습니다. 시연용 정보만 사용해 주세요.</p>
      </>}
    </Dialog>}
  </main>
}

export function Link({ children, onClick, subtle = false }: { children: ReactNode; onClick: () => void; subtle?: boolean }) {
  return <button type="button" className={'flow-link' + (subtle ? ' subtle' : '')} onClick={onClick}>{children}<span aria-hidden="true">→</span></button>
}

export function LabCards({ spaces, selected, onSelect, current, last }: {
  spaces: Space[]; selected: string; onSelect: (id: string) => void; current?: string; last?: string
}) {
  return <div className="lab-options" role="radiogroup" aria-label="연구실 목록">
    {spaces.map(({ lab, member }) => <label className="lab-option" key={lab.id}>
      <input type="radio" name="lab" value={lab.id} checked={selected === lab.id} onChange={() => onSelect(lab.id)}/>
      <strong>{lab.name}</strong>
      <span>{[lab.institution, member.role, lab.id === current ? '현재 사용 중' : lab.id === last ? '마지막 접속' : '', current && lab.id === selected && lab.id !== current ? '선택됨' : ''].filter(Boolean).join(' · ')}</span>
    </label>)}
  </div>
}

export function ProfileFields({ member, editing = false }: { member: Member; editing?: boolean }) {
  return <>
    <label>표시 이름<input name="name" defaultValue={member.name} placeholder="표시 이름을 입력하세요" required maxLength={40}/></label>
    <div className={editing ? 'profile-pair' : 'field-stack'}>
      <label>소속 학과/부서{!editing && ' (선택)'}<input name="department" defaultValue={member.department} maxLength={80} placeholder="학과 및 부서를 입력하세요"/></label>
      <label>과정/직위{!editing && ' (선택)'}<input list="positions" name="position" defaultValue={member.position} maxLength={40} placeholder="과정 및 직위를 선택하세요"/></label>
      <datalist id="positions">{['학부연구생','석사과정','박사과정','석박사통합과정','연구원','교수'].map(value => <option key={value} value={value}/>)}</datalist>
    </div>
  </>
}

export function profileValues(form: FormData): Profile {
  return { name: String(form.get('name')), department: String(form.get('department')), position: String(form.get('position')) }
}

type AuthProps = {
  signup: boolean
  changePage: () => void
  submit: (email: string, password: string, name: string) => Promise<void>
}

export function AuthForm({ signup, changePage, submit }: AuthProps) {
  const [challenge, setChallenge] = useState<{ number: string; email: string; expires: number }>()
  const [verified, setVerified] = useState(false)
  const [number, setNumber] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [help, setHelp] = useState(false)
  const email = useRef<HTMLInputElement>(null)
  const otp = useRef<HTMLInputElement>(null)

  function send() {
    const field = email.current!
    if (!field.reportValidity()) return
    setError('')
    setNumber('')
    setChallenge({ email: normalizeEmail(field.value), number: verificationNumber(), expires: Date.now() + 300000 })
    otp.current?.focus()
  }

  function verify() {
    if (!challenge || challenge.email !== normalizeEmail(email.current!.value)) return setError('인증번호를 먼저 요청해 주세요.')
    if (challenge.expires <= Date.now()) return setError('인증번호가 만료되었습니다. 다시 요청해 주세요.')
    if (number !== challenge.number) return setError('인증번호 6자리를 다시 확인해 주세요.')
    setVerified(true)
    setError('')
  }

  async function proceed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const address = normalizeEmail(email.current!.value)
    if (signup && (!verified || address !== challenge?.email)) {
      setError('이메일 인증을 완료해 주세요.')
      otp.current?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      await submit(address, String(form.get('password')), String(form.get('name') ?? ''))
    } catch (err) {
      setError(err instanceof Error ? err.message : '잠시 후 다시 시도해 주세요.')
    } finally { setBusy(false) }
  }

  return <form className="entry-form" onSubmit={proceed} onChange={() => setError('')}>
    <h1>{signup ? '계정 만들기' : '로그인'}</h1>
    <div className="field-stack">
      <label>이메일<input ref={email} name="email" type="email" autoComplete="email" required maxLength={254}
        placeholder="name@university.ac.kr" onChange={() => { setVerified(false); setNumber(''); setChallenge(undefined) }}/></label>
      {signup && <section className="verification" aria-label="이메일 인증">
        <div className="verify-row">
          <strong>이메일 인증</strong>
          <button className="entry-btn outline" type="button" onClick={send} disabled={verified}>
            {verified ? '인증 완료' : challenge ? '다시 받기' : '인증번호 보내기'}
          </button>
        </div>
        <p role="status">{verified ? '이메일 확인을 마쳤습니다.' : challenge
          ? <>시연용 인증번호 <b>{challenge.number}</b> · 5분간 유효합니다.</>
          : '시연용 인증번호는 메일 대신 여기에 표시됩니다.'}</p>
        <div className="verify-row">
          <input ref={otp} inputMode="numeric" autoComplete="one-time-code" aria-label="인증번호 6자리"
            value={number} readOnly={verified} placeholder="인증번호 6자리"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); verify() } }}
            onChange={e => setNumber(e.target.value.replace(/\D/g, '').slice(0, 6))}/>
          <button type="button" className="entry-btn" onClick={verify} disabled={verified}>{verified ? '확인 완료' : '확인'}</button>
        </div>
      </section>}
      {signup && <label>이름<input name="name" autoComplete="name" required placeholder="이름을 입력해 주세요" maxLength={40}/></label>}
      <label>{signup ? '새 비밀번호' : '비밀번호'}<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'}
        required minLength={signup ? 8 : undefined} maxLength={128} placeholder={signup ? '시연용 비밀번호를 8자 이상 입력해 주세요' : '비밀번호를 입력해 주세요'}/></label>
    </div>
    <div className="entry-actions">
      {error && <p className="entry-error" role="alert">{error}</p>}
      <button className="entry-btn" disabled={busy}>{busy ? '확인 중…' : signup ? '계정 만들고 계속' : '로그인'}</button>
      {signup ? <p>이 PC에서 계정을 만들고 연구실을 선택할 수 있습니다.</p> :
        <button type="button" className="flow-link subtle" onClick={() => setHelp(true)}>비밀번호를 잊으셨나요?</button>}
    </div>
    <div className="entry-links">
      {!signup && <p>계정이 없나요?</p>}
      <Link onClick={changePage}>{signup ? '이미 계정이 있나요? 로그인하기' : '계정 만들기'}</Link>
    </div>
    {help && <Dialog title="로그인 도움말" close={() => setHelp(false)}>
      <p>계정을 만든 PC에서 같은 Windows 사용자로 로그인했는지 확인해 주세요.</p>
      <p>이 시연판에서는 이메일로 비밀번호를 재설정할 수 없습니다. 새 계정을 만들고 연구실 관리자에게 다시 초대를 요청할 수 있습니다.</p>
    </Dialog>}
  </form>
}
