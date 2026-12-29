import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { normalizeEmail } from './accounts'
import type { Member, Profile, Space } from './accounts'
import { confirmCode, requestCode } from './server'
import { version } from '../package.json'

const headlines = {
  signup: '계정을 만들고\n연구실에 참여하세요',
  login: '연구실 관리 시스템',
  reset: '비밀번호를\n다시 설정하세요',
  first: '첫 연구실을\n시작해 보세요',
  select: '연구실을 선택하고\n작업을 이어가세요',
  create: '우리 연구실의\n공간을 만드세요',
  invite: '초대 코드로\n구성원을 초대하세요',
  share: '참여할 사람에게\n코드를 전달하세요',
  join: '초대받은 연구실에\n합류하세요',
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
        <p>이메일로 받은 인증번호를 입력해 계정을 만드세요. 다른 PC에서도 같은 계정으로 로그인할 수 있습니다.</p>
        <p>대표자와 관리자는 초대 코드로 구성원을 초대할 수 있습니다. 관리자용 코드는 대표자만 발급할 수 있습니다.</p>
        <p>다른 연구실에 참여하려면 설정의 계정 정보에서 ‘연구실 전환하기’를 누르세요. 로그아웃도 계정 정보에서 할 수 있습니다.</p>
      </> : <>
        <p>이메일, 이름, 암호화된 비밀번호, 연구실 소속과 프로필, 초대 정보를 클라우드 서버(Supabase, 서울)에 저장합니다.</p>
        <p>연구 아카이브에 등록한 파일과 링크, 사업과 연구, 참여자, 댓글과 검토 요청을 Supabase에 저장합니다. NAS 자료는 서버에 제목과 분류, 열람 정보만 등록합니다.</p>
        <p>NAS 경로와 기존 로컬 자료, 일정, 회의록, 로봇 정보는 이 PC에 남습니다. 직접 연 외부 링크에는 해당 사이트의 정책이 적용됩니다.</p>
        <p>로그아웃해도 PC에 저장한 자료는 남습니다. 개발 중인 버전이므로 시연용 정보만 사용해 주세요.</p>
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

type AuthPage = 'signup' | 'login' | 'reset'
type AuthProps = {
  page: AuthPage
  notice: string
  changePage: (page: AuthPage) => void
  submit: (email: string, password: string, name: string) => Promise<void>
}

const authText = {
  signup: { title: '계정 만들기', button: '계정 만들고 계속' },
  login: { title: '로그인', button: '로그인' },
  reset: { title: '비밀번호 재설정', button: '비밀번호 바꾸고 로그인' },
}

export function AuthForm({ page, notice, changePage, submit }: AuthProps) {
  const [sentTo, setSentTo] = useState('')
  const [verified, setVerified] = useState(false)
  const [number, setNumber] = useState('')
  const [error, setError] = useState(notice)
  const [busy, setBusy] = useState(false)
  const email = useRef<HTMLInputElement>(null)
  const otp = useRef<HTMLInputElement>(null)
  const password = useRef<HTMLInputElement>(null)
  const confirmation = useRef<HTMLInputElement>(null)
  const [mismatch, setMismatch] = useState(false)
  const login = page === 'login'

  function checkPasswords() {
    const repeated = confirmation.current?.value
    const different = !!repeated && repeated !== password.current?.value
    setMismatch(different)
    return !different
  }

  async function attempt(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err instanceof Error ? err.message : '잠시 후 다시 시도해 주세요.')
    } finally { setBusy(false) }
  }

  function send() {
    const field = email.current!
    if (!field.reportValidity()) return
    void attempt(async () => {
      const address = normalizeEmail(field.value)
      await requestCode(address, page === 'signup')
      setNumber('')
      setSentTo(address)
      otp.current?.focus()
    })
  }

  function verify() {
    if (!sentTo) return setError('인증번호를 먼저 요청해 주세요.')
    if (number.length !== 6) return setError('인증번호 6자리를 입력해 주세요.')
    void attempt(async () => {
      await confirmCode(sentTo, number)
      setVerified(true)
    })
  }

  function proceed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (!login && !verified) {
      setError('이메일 인증을 완료해 주세요.')
      otp.current?.focus()
      return
    }
    if (!login && !checkPasswords()) {
      confirmation.current?.focus()
      return
    }
    void attempt(() => submit(normalizeEmail(email.current!.value), password.current!.value, String(form.get('name') ?? '').trim()))
  }

  return <form className={login ? 'entry-form' : 'entry-form password-form'} onSubmit={proceed} onChange={() => setError('')}>
    <h1>{authText[page].title}</h1>
    <div className="field-stack">
      <label>이메일<input ref={email} name="email" type="email" autoComplete="email" required maxLength={254} readOnly={verified}
        placeholder="name@university.ac.kr" onChange={() => { setNumber(''); setSentTo('') }}/></label>
      {!login && <section className="verification" aria-label="이메일 인증">
        <div className="verify-row">
          <strong>이메일 인증</strong>
          <button className="entry-btn outline" type="button" onClick={send} disabled={verified || busy}>
            {verified ? '인증 완료' : sentTo ? '다시 받기' : '인증번호 보내기'}
          </button>
        </div>
        <p role="status">{verified ? '이메일 확인을 마쳤습니다.' : !sentTo ? '입력한 이메일로 인증번호를 보냅니다.'
          : page === 'signup' ? '인증번호를 보냈습니다. 10분 안에 입력해 주세요.'
          : '가입된 이메일이면 인증번호가 도착합니다. 10분 안에 입력해 주세요.'}</p>
        <div className="verify-row">
          <input ref={otp} inputMode="numeric" autoComplete="one-time-code" aria-label="인증번호 6자리"
            value={number} readOnly={verified} placeholder="인증번호 6자리"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!verified) verify() } }}
            onChange={e => setNumber(e.target.value.replace(/\D/g, '').slice(0, 6))}/>
          <button type="button" className="entry-btn" onClick={verify} disabled={verified || busy}>{verified ? '확인 완료' : '확인'}</button>
        </div>
      </section>}
      {page === 'signup' && <label>이름<input name="name" autoComplete="name" required pattern=".*\S.*" title="이름을 입력해 주세요"
        placeholder="이름을 입력해 주세요" maxLength={40}/></label>}
      <label>{page === 'reset' ? '새 비밀번호' : '비밀번호'}<input ref={password} name="password" type="password"
        autoComplete={login ? 'current-password' : 'new-password'} onBlur={login ? undefined : checkPasswords} onChange={mismatch ? checkPasswords : undefined}
        required minLength={login ? undefined : 8} maxLength={72} placeholder={login ? '비밀번호를 입력해 주세요' : '비밀번호를 8자 이상 입력해 주세요'}/></label>
      {!login && <div className="password-confirmation">
        <label>{page === 'reset' ? '새 비밀번호 확인' : '비밀번호 확인'}
          <input ref={confirmation} name="passwordConfirmation" type="password" autoComplete="new-password" required maxLength={72}
            placeholder="비밀번호를 한 번 더 입력해 주세요" onBlur={checkPasswords} onChange={mismatch ? checkPasswords : undefined}
            aria-invalid={mismatch} aria-describedby={mismatch ? 'password-error' : undefined}/>
        </label>
        {mismatch && <p id="password-error" className="entry-error" role="alert">비밀번호가 일치하지 않습니다. 다시 입력해 주세요.</p>}
      </div>}
    </div>
    <div className="entry-actions">
      {error && <p className="entry-error" role="alert">{error}</p>}
      <button className="entry-btn" disabled={busy}>{busy ? '확인 중…' : authText[page].button}</button>
      {login && <button type="button" className="flow-link subtle" onClick={() => changePage('reset')}>비밀번호를 잊으셨나요?</button>}
    </div>
    <div className="entry-links">
      {login && <p>계정이 없나요?</p>}
      <Link onClick={() => changePage(login ? 'signup' : 'login')}>{login ? '계정 만들기' : page === 'signup' ? '이미 계정이 있나요? 로그인하기' : '로그인으로 돌아가기'}</Link>
    </div>
  </form>
}
