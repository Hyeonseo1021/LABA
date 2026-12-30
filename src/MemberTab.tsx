import { useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import type { Lab, Member } from './accounts'
import { Dialog } from './AccountUI'
import { memberList, noticeList, taskList } from './dashboardStore'
import type { MemberProfile } from './dashboardStore'
import type { Meeting, Project } from './data'
import { activity, maskAccount, maskAddress, maskBirth, rankOf, ranks } from './member'
import type { Rank } from './member'
import PublicSchedule from './PublicSchedule'
import { useList } from './useList'
import './member.css'

type Props = {
  lab: Lab; member: Member; meetings: Meeting[]; projects: Project[]; now: Date
  save: (meetings: Meeting[]) => void; invite: () => void
}

const signatureLimit = 500 * 1024

export default function MemberTab({ lab, member, meetings, projects, now, save: saveMeetings, invite }: Props) {
  const profiles = useList(useMemo(() => memberList(lab.id), [lab.id]))
  const notices = useList(useMemo(() => noticeList(lab.id), [lab.id]))
  const tasks = useList(useMemo(() => taskList(lab.id, member.userId), [lab.id, member.userId]))
  const [query, setQuery] = useState('')
  const [rank, setRank] = useState<Rank>()
  const [selected, setSelected] = useState(member.userId)
  const [view, setView] = useState<'info' | 'schedule'>('info')
  const [dialog, setDialog] = useState<'edit' | 'remove'>()
  const file = useRef<HTMLInputElement>(null)

  if (profiles.failed) return <p className="home-status card" role="alert">저장된 목록을 읽을 수 없습니다.</p>
  if (!profiles.ready) return <p className="home-status card" role="status">불러오는 중…</p>

  const profileOf = (id: string) => profiles.items.find(item => item.id === id)
  const order = (person: Member) => { const at = ranks.indexOf(rankOf(person.position) as Rank); return at < 0 ? ranks.length : at }
  const word = query.trim().toLowerCase()
  const shown = lab.members.filter(person => {
    const profile = profileOf(person.userId)
    return (!rank || rankOf(person.position) === rank)
      && [person.name, profile?.englishName, ...profile?.fields ?? []].some(text => text?.toLowerCase().includes(word))
  }).sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'ko'))

  const person = lab.members.find(item => item.userId === selected) ?? member
  const profile: MemberProfile = profileOf(person.userId) ?? { id: person.userId }
  const self = person.userId === member.userId
  // 주소·계좌번호·생년월일·서명을 포함해, 수정은 본인과 대표자만 할 수 있다.
  const full = self || member.role === '대표자'
  const title = person.position || person.role
  const stats = activity(meetings, notices.items, self && tasks.ready ? tasks.items : undefined, person.userId, now)

  const secret = (value: string | undefined, mask: (value: string) => string) => value && (full ? value : mask(value))
  const info = [
    ['영문 이름', profile.englishName], ['학번', profile.studentNo],
    ['이메일', profile.email], ['전화번호', profile.phone],
    ['연구자 등록 번호', profile.researcherNo],
    ['생년월일', full ? profile.birth?.replaceAll('-', '.') : secret(profile.birth, maskBirth)],
    ['주소', secret(profile.address, maskAddress)], ['계좌번호', secret(profile.account, maskAccount)],
  ]

  function select(id: string) {
    setSelected(id)
    profiles.report('')
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!full) return
    const fields = new FormData(event.currentTarget)
    const field = (name: string) => String(fields.get(name) ?? '').trim() || undefined
    const research = [...new Set((field('fields') ?? '').split(',').map(item => item.trim()).filter(Boolean))]
    if (await profiles.put({
      ...profile, englishName: field('englishName'), studentNo: field('studentNo'), email: field('email'),
      phone: field('phone'), researcherNo: field('researcherNo'), birth: field('birth'), address: field('address'),
      account: field('account'), fields: research.length ? research : undefined,
    })) setDialog(undefined)
  }
  function upload(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (!picked || !full) return
    if (!['image/png', 'image/jpeg'].includes(picked.type)) return profiles.report('PNG 또는 JPG 이미지를 선택해 주세요.')
    if (picked.size > signatureLimit) return profiles.report('서명 이미지는 500KB 이하만 등록할 수 있습니다.')
    const reader = new FileReader()
    reader.onload = () => void profiles.put({ ...profile, signature: { image: String(reader.result), at: now.toISOString() } })
    reader.onerror = () => profiles.report('이미지를 읽지 못했습니다.')
    reader.readAsDataURL(picked)
  }

  return <div className="member-page" role="tabpanel" aria-label="멤버">
    <div className="member-head">
      <h1>멤버</h1>
      {member.role !== '구성원' && <button className="button dark" onClick={invite}>구성원 초대</button>}
    </div>
    <div className="member-layout">
      <aside className="member-list card">
        <input type="search" aria-label="이름, 연구 분야 검색" placeholder="이름, 연구 분야 검색" value={query} onChange={e => setQuery(e.target.value)}/>
        <div className="member-ranks">
          {ranks.map(name => <button key={name} aria-pressed={rank === name} onClick={() => setRank(rank === name ? undefined : name)}>{name}</button>)}
        </div>
        <strong>전체 {lab.members.length}명</strong>
        <ul>
          {shown.map(item => <li key={item.userId}>
            <button aria-current={item.userId === person.userId ? 'true' : undefined} onClick={() => select(item.userId)}>
              <span className="member-photo" aria-hidden="true">{item.name.slice(0, 1)}</span>
              <span><b>{item.name}{item.userId === member.userId && ' (나)'}</b><small>{item.position || item.role}</small></span>
              {item.userId === member.userId && <i role="img" aria-label="온라인"/>}
            </button>
          </li>)}
        </ul>
        {!shown.length && <p>조건에 맞는 멤버가 없습니다.</p>}
        <footer>
          {shown.length}명 표시 중
          {shown.length < lab.members.length && <> · <button onClick={() => { setQuery(''); setRank(undefined) }}>전체 멤버 보기 →</button></>}
        </footer>
      </aside>

      <div className="member-detail">
        <header className="member-header card">
          <span className="member-photo" aria-hidden="true">{person.name.slice(0, 1)}</span>
          <div>
            <p><strong>{person.name}</strong><small>{title}</small></p>
            <small>{profile.email ?? '이메일 미등록'}</small>
          </div>
          {self && <span className="member-online">● 온라인</span>}
        </header>
        <div className="member-views card" role="tablist" aria-label="멤버 보기">
          <button role="tab" aria-selected={view === 'info'} onClick={() => setView('info')}>정보</button>
          <button role="tab" aria-selected={view === 'schedule'} onClick={() => setView('schedule')}>공개 일정</button>
        </div>

        {view === 'schedule' ? <PublicSchedule key={person.userId} lab={lab} userId={member.userId} person={person}
          meetings={meetings} projects={projects} now={now} save={saveMeetings}/> : <div className="member-info">
          <section className="member-profile card">
            <div className="member-title">
              <span className="member-photo" aria-hidden="true">{person.name.slice(0, 1)}</span>
              <div>
                <h2>{person.name}<span>{title}</span></h2>
                <p>{[person.department, lab.name].filter(Boolean).join(' · ')}</p>
              </div>
              {full && <button className="button" onClick={() => { profiles.report(''); setDialog('edit') }}>정보 수정</button>}
            </div>
            <dl>
              {info.map(([label, value]) => <div key={label}><dt>{label}</dt><dd data-empty={!value}>{value || '미등록'}</dd></div>)}
            </dl>
            <h3>연구 분야</h3>
            {profile.fields ? <ul className="member-fields">{profile.fields.map(item => <li key={item}>{item}</li>)}</ul>
              : <p className="member-note">등록된 연구 분야가 없습니다.</p>}
          </section>

          <div className="member-side">
            <section className="member-signature card">
              <h3>서명 정보</h3>
              <div>
                {!profile.signature ? <span>등록된 서명이 없습니다.</span>
                  : full ? <img src={profile.signature.image} alt={person.name + ' 서명'}/>
                  : <span>서명 등록됨<br/>본인과 대표자만 볼 수 있습니다.</span>}
              </div>
              <p>등록일<span>{profile.signature ? new Date(profile.signature.at).toLocaleDateString('ko-KR') : '–'}</span></p>
              {full && <div className="member-actions">
                <button className="button dark" onClick={() => file.current?.click()}>서명 등록/변경</button>
                <button className="button danger" disabled={!profile.signature} onClick={() => setDialog('remove')}>삭제</button>
                <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={upload}/>
              </div>}
              <small>행정 서류 자동 작성 시 사용됩니다</small>
              {full && <small>PNG·JPG, 500KB 이하 · 이 PC에만 저장됩니다</small>}
            </section>
            <section className="member-activity card">
              <h3>활동 요약<small>이번 달</small></h3>
              <div>
                <p><strong>{stats.meetings}</strong><small>참석 회의 수</small></p>
                <p><strong>{stats.tasks ?? '–'}</strong><small>완료 작업 수{!self && <><br/>(본인만)</>}</small></p>
                <p><strong>{notices.ready ? stats.notices : '–'}</strong><small>작성 공지 수</small></p>
              </div>
            </section>
          </div>
        </div>}
        {!dialog && profiles.message && <p role="alert">{profiles.message}</p>}
      </div>
    </div>

    {dialog === 'edit' && full && <Dialog title="멤버 정보 수정" close={() => setDialog(undefined)}>
      <form className="member-editor" onSubmit={save}>
        <p><strong>{person.name}</strong><small>이름·직위·소속은 설정의 프로필에서 바꿉니다.</small></p>
        <div>
          <label className="field">영문 이름<input name="englishName" maxLength={60} defaultValue={profile.englishName}/></label>
          <label className="field">학번<input name="studentNo" maxLength={20} defaultValue={profile.studentNo}/></label>
          <label className="field">이메일<input type="email" name="email" maxLength={80} defaultValue={profile.email}/></label>
          <label className="field">전화번호<input type="tel" name="phone" maxLength={20} defaultValue={profile.phone}/></label>
          <label className="field">연구자 등록 번호<input name="researcherNo" maxLength={20} defaultValue={profile.researcherNo}/></label>
          <label className="field">생년월일<input type="date" name="birth" min="1900-01-01" max="9999-12-31" defaultValue={profile.birth}/></label>
          <label className="field">주소<input name="address" maxLength={120} defaultValue={profile.address}/></label>
          <label className="field">계좌번호<input name="account" maxLength={40} placeholder="은행명 123-456-7890" defaultValue={profile.account}/></label>
        </div>
        <label className="field">연구 분야 (쉼표로 구분)<input name="fields" maxLength={120} placeholder="멀티모달 AI, 데이터 분석" defaultValue={profile.fields?.join(', ')}/></label>
        {profiles.message && <p role="alert">{profiles.message}</p>}
        <footer>
          <button type="button" className="button" onClick={() => setDialog(undefined)}>취소</button>
          <button className="button dark">저장</button>
        </footer>
      </form>
    </Dialog>}
    {dialog === 'remove' && full && <Dialog title="서명 삭제" close={() => setDialog(undefined)}>
      <div className="member-editor">
        <p>{person.name} 님의 서명을 삭제합니다. 삭제하면 되돌릴 수 없습니다.</p>
        {profiles.message && <p role="alert">{profiles.message}</p>}
        <footer>
          <button type="button" className="button" onClick={() => setDialog(undefined)}>취소</button>
          <button className="button danger" onClick={async () => {
            if (await profiles.put({ ...profile, signature: undefined })) setDialog(undefined)
          }}>삭제</button>
        </footer>
      </div>
    </Dialog>}
  </div>
}
