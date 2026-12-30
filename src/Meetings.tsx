import { useEffect, useRef, useState } from 'react'
import type { Lab } from './accounts'
import type { ArchiveItem, Meeting, Project } from './data'
import { readList } from './data'
import { dayKey, days, shiftMonth } from './schedule'
import type { MeetingRecord } from './meetingRecords'
import { asDate, dateText, isDuplicateFollowUp, minutesKey, occurrenceId, relatedMeetings, scheduledDays, startRecord, when } from './meetingRecords'
import { MeetingHistory } from './MeetingHistory'
import { initialHistoryFilters } from './historyFilters'
import { Details, MeetingDialog, MeetingForm } from './MeetingUI'
import ScheduleEditor from './ScheduleEditor'
import MeetingLive from './MeetingLive'
import MeetingMinutes from './MeetingMinutes'
import Icon from './Icons'
import './meetings.css'

type Props = {
  meetings: Meeting[]
  save: (events: Meeting[]) => void
  userId: string
  lab: Lab
  projects: Project[]
  items: ArchiveItem[]
  download: (item: ArchiveItem) => Promise<void>
  preview: (item: ArchiveItem) => Promise<Blob>
  now: Date
}
type Popup = { type: 'create' | 'day'; day: string } | { type: 'details' | 'edit'; event: Meeting }

export default function Meetings({ meetings, save, userId, lab, projects, items, download, preview, now }: Props) {
  const [month, setMonth] = useState(now)
  const [popup, show] = useState<Popup>()
  const [current, open] = useState<string>()
  const [browsing, browse] = useState(false)
  const [filters, filter] = useState(initialHistoryFilters)
  const [error, report] = useState('')
  const booking = useRef<string | undefined>(undefined)
  useEffect(() => { booking.current = undefined }, [meetings])
  const [records, setRecords] = useState(() => {
    try { return readList<MeetingRecord>(minutesKey(lab.id)) } catch { return null }
  })
  if (!records) return <p role="alert">회의록을 읽을 수 없어 저장을 중단했습니다. 저장된 데이터를 확인해 주세요.</p>
  const record = records.find(r => r.id === current)
  const close = () => show(undefined)
  function persist(next: MeetingRecord) {
    if (!records) return false
    const updated = [next, ...records.filter(r => r.id !== next.id)]
    try {
      localStorage.setItem(minutesKey(lab.id), JSON.stringify(updated))
      setRecords(updated)
      return true
    } catch {
      report('회의록을 저장하지 못했습니다. 이 PC의 저장 공간을 확인해 주세요.')
      return false
    }
  }
  function book(event: Meeting) {
    if (event.followUpFor && (booking.current === event.followUpFor || isDuplicateFollowUp(meetings, event))) {
      report('이미 예약한 후속 회의가 있어요. 예약 내역을 확인하세요.')
      return false
    }
    try {
      booking.current = event.followUpFor
      save([...meetings, { ...event, id: crypto.randomUUID() }])
      setMonth(asDate(event.day))
      close()
      return true
    } catch {
      booking.current = undefined
      report('일정을 저장하지 못했습니다. 이 PC의 저장 공간을 확인해 주세요.')
      return false
    }
  }
  const alert = error && <MeetingDialog title="저장 실패" hint={error} close={() => report('')}/>
  if (record) {
    const { previous, next } = relatedMeetings(record, records)
    const props = { lab, userId, record, previous, back: () => open(undefined),
      backLabel: browsing ? '회의록 목록으로' : '회의 일정으로',
      update: (changes: Partial<MeetingRecord>) => persist({ ...record, ...changes }) }
    return <div className="meet-page" key={record.id}>{record.stage === 'live' ?
      <MeetingLive {...props} items={items} projects={projects} download={download} preview={preview}/> :
      <MeetingMinutes {...props} items={items} projects={projects} meetings={meetings} book={book}
        nextRecord={next} openRecord={open} agenda={() => { browse(false); open(undefined) }}/>}
      {alert}
    </div>
  }
  if (browsing) return <div className="meet-page">
    <MeetingHistory records={records} projects={projects} filters={filters} onFilter={filter}
      open={open} back={() => browse(false)}/>
  </div>
  const today = dayKey(now)
  const cells = scheduledDays(month, meetings, records)
  const events = cells.flatMap(cell => cell?.events ?? [])
  const monthText = month.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long' })
  const inMonth = today.slice(0, 7) === dayKey(month).slice(0, 7)
  const selected = popup?.type === 'details' || popup?.type === 'edit' ? popup.event : undefined
  const original = meetings.find(m => m.id === selected?.id)
  const history = [...records].sort((a, b) => Number(b.stage === 'live') - Number(a.stage === 'live') || b.started - a.started)
  const rows = (entries: Meeting[]) => entries.map(event =>
    <article className="meet-row" key={occurrenceId(event)}>
      <div><b>{when(event)}</b><h3>{event.title}</h3></div>
      <button className="mb plain" onClick={() => show({ type: 'details', event })}>일정 보기</button>
    </article>)
  const create = (day: string) => show({ type: 'create', day })
  return <div className="meet-page">
    <header className="meet-bar">
      <h1>회의 일정</h1>
      <button className="mb primary" onClick={() => create(inMonth ? today : dayKey(month).slice(0, 8) + '01')}>
        <Icon name="plus" size={14}/> 회의 만들기
      </button>
    </header>
    <div className="meet-grid agenda">
      <section className="meet-card meet-plan">
        <h2>예정된 회의</h2>
        <p>{monthText}</p>
        <div className="meet-scroll">
          {rows(events.filter(event => event.day >= today))}
          {!events.some(event => event.day >= today) && <div className="meet-empty">
            <strong>예정된 회의가 없어요.</strong>
            <p>회의 만들기에서 세미나나 미팅을 추가하세요.</p>
          </div>}
          {events.some(event => event.day < today) && <><h4>시작하지 않은 지난 일정</h4>{rows(events.filter(event => event.day < today))}</>}
        </div>
      </section>
      <aside className="meet-stack">
        <section className="meet-card meet-month">
          <header>
            <button className="meet-link" title="이번 달로 이동" onClick={() => setMonth(now)}>{monthText}</button>
            <b>예정된 회의</b>
            <button aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}><Icon name="chevronLeft" size={15}/></button>
            <button aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}><Icon name="chevronRight" size={15}/></button>
          </header>
          <div className="meet-days">{days.map(day => <b key={day}>{day}</b>)}
            {cells.map((cell, i) => cell ? <button key={cell.day} aria-current={cell.day === today ? 'date' : undefined}
              className={cell.events.length ? 'planned' : ''} aria-label={dateText(cell.day) + ' 일정 ' + cell.events.length + '개'}
              onClick={() => show({ type: 'day', day: cell.day })}>{cell.date.getDate()}</button> : <span key={i}/>)}
          </div>
        </section>
        <section className="meet-card meet-history">
          <header><h2>지난 회의록</h2>
            <button className="meet-link" onClick={() => browse(true)}>회의록 전체 보기</button>
          </header>
          <div className="meet-scroll">
            {history.map(r => <button key={r.id} onClick={() => open(r.id)}>
              <strong>{r.event.title}</strong><small>{r.stage === 'live' ? '진행 중 · 이어하기' : r.stage === 'review' ? '마무리 중' : dateText(r.event.day)}</small>
            </button>)}
            {!records.length && <div className="meet-empty">저장된 회의록이 없어요.</div>}
          </div>
        </section>
      </aside>
    </div>
    {popup?.type === 'day' && <MeetingDialog title={dateText(popup.day) + ' 일정'} close={close}
      actions={<button className="mb primary" onClick={() => create(popup.day)}>회의 만들기</button>}>
      {rows(events.filter(event => event.day === popup.day))}
      {!events.some(event => event.day === popup.day) && <p>이날 예정된 회의가 없어요.</p>}
    </MeetingDialog>}
    {popup?.type === 'create' && <MeetingForm mode="create" lab={lab} userId={userId} close={close} projects={projects} items={items}
      initial={{ id: '', kind: '미팅', title: '', day: popup.day, time: '', ownerId: userId, place: '' }}
      commit={book}/>}
    {popup?.type === 'details' && selected && <MeetingDialog title="일정 상세" close={close}
      actions={<>
        {selected.ownerId === userId && <button type="button" className="mb plain" onClick={() => show({ type: 'edit', event: selected })}>일정 변경</button>}
        <button type="button" className="mb primary" onClick={() => {
          const entry = startRecord(selected)
          if (persist(entry)) { close(); open(entry.id) }
        }}>회의 시작</button>
      </>}>
      <Details event={selected} lab={lab}/>
    </MeetingDialog>}
    {popup?.type === 'edit' && original && <ScheduleEditor lab={lab} userId={userId} projects={projects} seminarItems={items}
      current={original} date={original.day} initialKind={original.kind} close={close}
      commit={entry => {
        const rest = meetings.filter(m => m.id !== original.id)
        save(entry ? [...rest, entry] : rest)
        if (entry) setMonth(asDate(entry.day))
        close()
      }}/>}
    {alert}
  </div>
}
