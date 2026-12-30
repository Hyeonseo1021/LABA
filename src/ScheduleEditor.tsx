import { useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from './AccountUI'
import type { Lab } from './accounts'
import type { Meeting, Project } from './data'
import { days, groups, labels } from './schedule'
import switchOn from './assets/home/dropdown.svg'

type Props = {
  current?: Meeting
  initialKind: Meeting['kind']
  date: string
  preset?: { time?: string; endTime?: string; guests?: string[] } // 새 일정 창에 미리 채울 값
  lab: Lab
  projects: Project[]
  userId: string
  close: () => void
  commit: (entry: Meeting | null) => void
}

export function Toggle({ label, enabled, change }: { label: string; enabled: boolean; change: () => void }) {
  return <button type="button" className="schedule-toggle" role="switch" aria-checked={enabled}
    aria-label={label} onClick={change}>{enabled ? <img alt="" src={switchOn}/> : <span/>}</button>
}

export default function ScheduleEditor({ current, initialKind, date, preset, lab, projects, userId, close, commit }: Props) {
  const [kind, setKind] = useState(current?.kind ?? initialKind)
  const [repeat, setRepeat] = useState(current?.repeat)
  const [online, setOnline] = useState(!!current?.online)
  const [reminder, setReminder] = useState(current?.reminder)
  const [guests, setGuests] = useState(current?.guests ?? preset?.guests ?? [])
  const [removing, setRemoving] = useState(false)
  const [day, setDay] = useState(current?.day ?? date)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [error, report] = useState('')
  const readonly = !!current && current.ownerId !== userId
  const choices = projects.flatMap(project => project.research.map((name, index) => ({
    label: project.year + '년 · ' + project.project + ' / ' + name, id: project.studyIds?.[index],
  })))
  const selected = lab.members.filter(person => guests.includes(person.userId))
  const shown = showAll ? selected : selected.slice(0, 3)
  const matches = lab.members.filter(person => !guests.includes(person.userId)
    && person.name.toLowerCase().includes(query.trim().toLowerCase()))
  const repeatHint = !repeat || !day ? '' : repeat === 'weekly'
    ? '매주 ' + days[new Date(day + 'T12:00:00').getDay()] + '요일에 반복됩니다.'
    : '매월 ' + Number(day.slice(-2)) + '일에 반복됩니다.'
  function invite(userId: string) {
    setGuests([...guests, userId])
    setQuery('')
  }
  function save(entry: Meeting | null) {
    try { commit(entry) } catch { report('일정을 저장하지 못했습니다. 저장 공간을 확인해 주세요.') }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (readonly) return
    const form = new FormData(event.currentTarget)
    const field = (key: string) => String(form.get(key) ?? '').trim()
    if (!field('title')) return report('일정 제목을 입력해 주세요.')
    if (field('endTime') && field('time') >= field('endTime')) return report('종료 시간은 시작 시간보다 늦어야 합니다.')
    if (online && !/^https?:\/\//i.test(field('place'))) return report('http 또는 https로 시작하는 링크를 입력해 주세요.')
    save({
      id: current?.id ?? crypto.randomUUID(), title: field('title'), kind, ownerId: userId,
      followUpFor: kind === '개인' ? undefined : current?.followUpFor,
      day: field('day'), time: field('time'), endTime: field('endTime'), place: field('place'),
      online, guests: kind === '개인' ? [] : guests, reminder, repeat, research: choices.find(c => c.id === field('research'))?.label ?? field('research'),
      studyId: choices.find(c => c.id === field('research'))?.id, memo: field('memo'),
    })
  }
  if (removing && current) return <Dialog title="일정을 삭제할까요?" close={() => setRemoving(false)}>
    <p>{current.title}{current.repeat ? ' · 반복 일정 전체가 삭제됩니다.' : ''}</p>
    <div className="switch-actions">
      <button className="button" onClick={() => setRemoving(false)}>취소</button>
      <button className="button danger" onClick={() => save(null)}>일정 삭제</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </Dialog>
  return <Dialog title={readonly ? '일정 상세' : current ? '일정 변경' : '새 일정 추가'} close={close}>
    <form className="schedule-editor" onSubmit={submit}>
      <p>{readonly ? '작성자만 일정을 변경할 수 있습니다.'
        : current ? '등록된 일정의 내용을 변경할 수 있어요.' : '연구실의 다음 일정을 함께 준비해 보세요.'}</p>
      <fieldset disabled={readonly}>
        <label className="field">제목 *<input autoFocus required name="title" defaultValue={current?.title} maxLength={100} placeholder="일정 제목을 입력하세요"/></label>
        <div className="field">카테고리 *
          <div className="schedule-options">{groups.map(value => <button type="button" key={value}
            aria-pressed={value === kind} onClick={() => setKind(value)}>{labels[value]}</button>)}
            <small>{kind === '개인' ? '내 계정에서만 보여요.' : '연구실 구성원이 이 PC에서 볼 수 있어요.'}</small></div>
        </div>
        <div className="schedule-dates">
          <label className="field">날짜 *<input name="day" type="date" min="1900-01-01" max="9999-12-31" value={day} onChange={e => setDay(e.target.value)} required/></label>
          <label className="field">시작 시간<input name="time" type="time" defaultValue={current?.time ?? preset?.time} required/></label>
          <label className="field">종료 시간<input name="endTime" type="time" defaultValue={current?.endTime ?? preset?.endTime}/></label>
        </div>
        <div className="field">
          <div className="schedule-caption">반복 설정<Toggle label="반복 설정" enabled={!!repeat} change={() => setRepeat(repeat ? undefined : 'weekly')}/></div>
          <div className="schedule-options">
            <button type="button" aria-pressed={!repeat} onClick={() => setRepeat(undefined)}>없음</button>
            <button type="button" aria-pressed={repeat === 'weekly'} onClick={() => setRepeat('weekly')}>매주</button>
            <button type="button" aria-pressed={repeat === 'monthly'} onClick={() => setRepeat('monthly')}>매월</button>
            <small>{repeatHint}{current?.repeat && ' 저장하면 반복 일정 전체가 변경됩니다.'}</small>
          </div>
        </div>
        <div className="field">
          <div className="schedule-caption">장소<div className="schedule-options">
            <button type="button" aria-pressed={!online} onClick={() => setOnline(false)}>오프라인</button>
            <button type="button" aria-pressed={online} onClick={() => setOnline(true)}>온라인 링크</button>
          </div></div>
          <input aria-label="장소" name="place" type={online ? 'url' : 'text'} defaultValue={current?.place} maxLength={500} placeholder={online ? 'https://' : '장소를 입력하세요'}/>
        </div>
        {kind !== '개인' && <div className="field">
          <div className="schedule-caption">참석자<small>총 {guests.length}명 선택됨</small></div>
          <div className="guest-picker" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setSearching(false) }}>
            <div className="guest-box">
              {shown.map(person => <button type="button" className="guest-chip" key={person.userId}
                aria-label={person.name + ' 참석자에서 빼기'} onClick={() => setGuests(guests.filter(id => id !== person.userId))}>
                <i>{person.name.slice(0,1)}</i>{person.name} <span aria-hidden="true">×</span></button>)}
              {selected.length > shown.length && <button type="button" className="guest-more"
                onClick={() => setShowAll(true)}>+{selected.length - shown.length}</button>}
              <input aria-label="참석자 이름 검색" placeholder="이름 검색" value={query}
                onFocus={() => setSearching(true)} onChange={e => { setQuery(e.target.value); setSearching(true) }}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); if (query.trim() && matches[0]) invite(matches[0].userId) }
                  if (e.key === 'Escape' && searching) { e.preventDefault(); setSearching(false) }
                }}/>
            </div>
            {searching && <div className="schedule-options">
              {matches.map(person => <button type="button" key={person.userId}
                onClick={() => invite(person.userId)}>{person.name}</button>)}
              {!matches.length && <small>추가할 수 있는 구성원이 없습니다.</small>}
            </div>}
          </div>
        </div>}
        <div className="field">
          <div className="schedule-caption">알림<Toggle label="알림 설정" enabled={!!reminder} change={() => setReminder(reminder ? undefined : 10)}/></div>
          {reminder && <div className="schedule-options">{[10, 60, 1440].map((minutes, index) =>
            <button type="button" key={minutes} aria-pressed={reminder === minutes} onClick={() => setReminder(minutes)}>
              {['10분 전','1시간 전','하루 전'][index]}</button>)}<small>작성자의 앱 알림에 표시됩니다.</small></div>}
        </div>
        <label className="field">관련 연구<select name="research" defaultValue={current?.studyId || current?.research}>
          <option value="">선택 안 함</option>{choices.map(({id, label}) => <option key={id || label} value={id || label}>{label}</option>)}
          {current?.research && !choices.some(c => c.id === current.studyId && c.label === current.research) &&
            <option value={current.research}>{current.research}</option>}
        </select></label>
        <label className="field">메모<textarea name="memo" rows={2} maxLength={2000} defaultValue={current?.memo} placeholder="공유할 내용을 입력하세요"/></label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {!readonly && <footer>
        {current && <button type="button" className="button danger" onClick={() => setRemoving(true)}>일정 삭제</button>}
        <button type="button" className="button" onClick={close}>취소</button>
        <button className="button dark">{current ? '변경 완료' : '저장'}</button>
      </footer>}
    </form>
  </Dialog>
}
