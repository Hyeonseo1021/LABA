import { useEffect, useRef, useState } from 'react'
import type { Lab, Member } from './accounts'
import { readList } from './data'
import type { Meeting, Project } from './data'
import { dayKey, days, eventsFor, groups, labels, monthCells, shiftMonth } from './schedule'
import type { Filter } from './schedule'
import NoticeTab from './NoticeTab'
import ResearchTab from './ResearchTab'
import MemberTab from './MemberTab'
import TodoPanel from './TodoPanel'
import MonthStats from './MonthStats'
import ScheduleEditor from './ScheduleEditor'
import '@fontsource/noto-sans-kr/400.css'
import '@fontsource/noto-sans-kr/500.css'
import '@fontsource/noto-sans-kr/700.css'
import './home.css'

type HomeProps = {
  lab: Lab
  member: Member
  projects: Project[]
  now: Date
  meetings: Meeting[]
  save: (events: Meeting[]) => void
  openArchive: () => void
  invite: () => void
}

const filters: Filter[] = ['전체', ...groups]
const tabs = ['캘린더', '공지사항', '진행중인 연구', '멤버'] as const
const timeText = (time: string) => time.endsWith(':00') ? Number(time.slice(0, 2)) + '시' : time

function MonthPicker({ date, select }: { date: Date; select: (date: Date) => void }) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(date.getFullYear())
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  return <div className="month-select" ref={root} onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <button className="month-label" aria-expanded={open} onClick={() => { setYear(date.getFullYear()); setOpen(!open) }}>
      {date.getMonth() + 1}월
    </button>
    {open && <div className="month-popup">
      <div><button aria-label="이전 해" disabled={year <= 1900} onClick={() => setYear(year - 1)}>‹</button>
        <strong>{year}년</strong>
        <button aria-label="다음 해" disabled={year >= 9999} onClick={() => setYear(year + 1)}>›</button>
      </div>
      {Array.from({length:12}, (_, month) => <button key={month}
        aria-pressed={month === date.getMonth() && year === date.getFullYear()}
        onClick={() => { select(shiftMonth(date, (year - date.getFullYear()) * 12 + month - date.getMonth())); setOpen(false) }}>
        {month + 1}월
      </button>)}
    </div>}
  </div>
}

export default function Home({ lab, member, projects, now, meetings, save, openArchive, invite }: HomeProps) {
  const [date, setDate] = useState(now)
  const [filter, setFilter] = useState<Filter>('전체')
  const [tab, setTab] = useState<(typeof tabs)[number]>('캘린더')
  const [view, setView] = useState<'month' | 'todo'>('month')
  const [list, setList] = useState(false)
  const [weekNotice, setWeekNotice] = useState(false)
  useEffect(() => {
    if (!weekNotice) return
    const timer = window.setTimeout(() => setWeekNotice(false), 2000)
    return () => window.clearTimeout(timer)
  }, [weekNotice])
  const [edit, setEdit] = useState<Meeting | 'new' | null>(null)
  const [error, setError] = useState('')
  const checkedKey = 'laba.schedule.checked.' + lab.id + '.' + member.userId
  const [checked, setChecked] = useState(() => {
    try { return readList<string>(checkedKey) } catch { return null }
  })
  const key = dayKey(date)
  const cells = monthCells(date)
  const weeks = cells.length / 7
  const leading = new Date(date.getFullYear(), date.getMonth(), 1).getDay()
  const events = eventsFor(meetings, date, filter)
  // 공지에서 방금 추가한 일정(fresh)은 강조하고, 원본 공지로 돌아갈 수 있게 한다.
  const [fresh, setFresh] = useState<{ id: string; noticeId: string }>()
  const [added, setAdded] = useState('')
  const [openNotice, setOpenNotice] = useState<string>()
  useEffect(() => {
    if (!added) return
    const timer = window.setTimeout(() => setAdded(''), 6000)
    return () => window.clearTimeout(timer)
  }, [added])
  function showEvent(meeting: Meeting, noticeId: string, isNew: boolean) {
    const day = new Date(meeting.day + 'T12:00:00')
    setDate(day)
    setFilter('전체')
    setList(false)
    setView('month')
    setTab('캘린더')
    setFresh({ id: meeting.id, noticeId })
    setAdded(isNew ? `${day.getMonth() + 1}월 ${day.getDate()}일 · ${labels[meeting.kind]}` : '')
  }
  const showGroups = filter === '전체' ? groups : [filter]
  const first = date.getFullYear() === 1900 && date.getMonth() === 0
  const last = date.getFullYear() === 9999 && date.getMonth() === 11

  function changeChecked(value: string) {
    if (!checked) return
    const next = checked.includes(value) ? checked.filter(id => id !== value) : [...checked, value]
    try {
      localStorage.setItem(checkedKey, JSON.stringify(next))
      setChecked(next)
      setError('')
    } catch { setError('일정 확인 상태를 저장하지 못했습니다.') }
  }

  function eventRow(event: Meeting) {
    if (event.id === fresh?.id) return <div className="agenda-new" key={event.id}>
      <button onClick={() => setEdit(event)}>
        <small>NEW</small><strong>{event.title}</strong>
        <span>{event.time}{event.endTime && '–' + event.endTime}{event.place && ' · ' + event.place}</span>
      </button>
      <button onClick={() => { setOpenNotice(fresh.noticeId); setTab('공지사항') }}>원본 공지 보기 →</button>
    </div>
    const token = key + '/' + event.id
    const done = checked?.includes(token)
    return <div className="agenda-item" data-kind={event.kind} key={event.id}>
      <button onClick={() => setEdit(event)} title={event.title} className={done ? 'checked' : ''}>
        {timeText(event.time)} | {event.title}
      </button>
      <button className="agenda-check" aria-pressed={!!done} aria-label={event.title + ' 일정 확인'}
        disabled={!checked} onClick={() => changeChecked(token)}>{done ? '✓' : ''}</button>
    </div>
  }

  return <div className="home-dashboard">
    <div className="home-tabbar">
      <div className="home-tabs" role="tablist" aria-label="홈 메뉴">
        {tabs.map(name => <button key={name} role="tab" aria-selected={tab === name} onClick={() => { setTab(name); setOpenNotice(undefined); setFresh(undefined); setAdded('') }}>{name}</button>)}
      </div>
    </div>
    {tab === '공지사항' ? <NoticeTab lab={lab} member={member} now={now} meetings={meetings} saveMeetings={save}
      initial={openNotice} showEvent={showEvent} openCalendar={() => { setView('month'); setTab('캘린더') }}/>
    : tab === '진행중인 연구' ? <ResearchTab lab={lab} member={member} projects={projects} today={dayKey(now)} openArchive={openArchive}/>
    : tab === '멤버' ? <section className="home-panel card" role="tabpanel" aria-label={tab}>
      <MemberTab lab={lab} member={member} invite={invite}/>
    </section> : <div className="calendar-tab" role="tabpanel" aria-label="캘린더">
      <div className="calendar-head">
        <h1>{view === 'month' ? '월별 일정' : '오늘 TO-DO'}</h1>
        {added && view === 'month' && <div className="added-toast" role="status">
          <strong>✓ 캘린더에 추가되었습니다</strong><span>{added}</span>
          <button aria-label="알림 닫기" onClick={() => setAdded('')}>×</button>
        </div>}
        <div className="view-switch">
          <button aria-pressed={view === 'month'} onClick={() => setView('month')}>월별 일정</button>
          <button aria-pressed={view === 'todo'} onClick={() => setView('todo')}>오늘 TO-DO</button>
        </div>
      </div>
      {view === 'todo' ? <TodoPanel labId={lab.id} userId={member.userId} today={dayKey(now)}/> : <>
      <MonthStats labId={lab.id} meetings={meetings} projects={projects} now={now}/>
      <div className="home-columns">
      <section className="home-calendar card" aria-label="연구실 캘린더">
        <header>
          <h2><span aria-hidden="true">▦</span>연구실 캘린더</h2>
          {/* 나중에 세미나 및 미팅 화면으로 연결한다. */}
          <button className="full-calendar" aria-disabled="true" title="세미나 및 미팅 화면 연결 예정">전체 보기 →</button>
        </header>
        <div className="calendar-tools">
          <div className="home-filters">
            {filters.map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {value === '전체' ? value : labels[value]}
            </button>)}
          </div>
          <div className="calendar-key">
            {groups.map((kind, index) => <span key={kind} data-kind={kind}><i/>{['나의', '랩', '회의'][index]}</span>)}
          </div>
        </div>
        <div className="home-month">
          <div className="month-actions">
            <div className="month-steps">
              <button aria-label="이전 달" disabled={first} onClick={() => setDate(shiftMonth(date,-1))}>‹</button>
              <MonthPicker date={date} select={setDate}/>
              <button aria-label="다음 달" disabled={last} onClick={() => setDate(shiftMonth(date,1))}>›</button>
              <button className="today-button" onClick={() => setDate(now)}>오늘</button>
            </div>
            <div className="year-steps">
              <button aria-label="이전 해" disabled={date.getFullYear() <= 1900} onClick={() => setDate(shiftMonth(date,-12))}>‹</button>
              <strong>{date.getFullYear()}</strong>
              <button aria-label="다음 해" disabled={date.getFullYear() >= 9999} onClick={() => setDate(shiftMonth(date,12))}>›</button>
            </div>
            <div className="range-switch">
              <button aria-pressed="true" onClick={() => setWeekNotice(false)}>월</button>
              <button aria-pressed="false" onClick={() => setWeekNotice(true)}>주</button>
              <span role="status">{weekNotice && '주 보기는 준비 중이에요.'}</span>
            </div>
          </div>
          <div className="day-names">{days.map(day => <span key={day}>{day}</span>)}</div>
          <div className="home-days" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
            {cells.map((day, index) => {
              if (!day) return <span className="day-outside" key={index} aria-hidden="true">
                {new Date(date.getFullYear(), date.getMonth(), index - leading + 1).getDate()}
              </span>
              const id = dayKey(day)
              // 칸에는 두 개만 보이므로 새 일정을 앞에 둔다.
              const dayEvents = eventsFor(meetings, day, filter).sort((a, b) => Number(b.id === fresh?.id) - Number(a.id === fresh?.id))
              return <div className="day-cell" key={id}>
                <button className="day-select" aria-label={id + ' 일정 ' + dayEvents.length + '건'}
                  aria-pressed={id === key} aria-current={id === dayKey(now) ? 'date' : undefined}
                  onClick={() => setDate(day)}/>
                <span className="day-number"><span>{day.getDate()}</span>
                  {!!dayEvents.length && <small>{dayEvents.length > 2 ? '+' + (dayEvents.length - 2) : ''}</small>}
                </span>
                {dayEvents.slice(0,2).map(event => <button className="day-event" data-kind={event.kind}
                  key={event.id} title={event.time + ' ' + event.title} data-new={event.id === fresh?.id || undefined}
                  onClick={() => { setDate(day); setEdit(event) }}>
                  {id === key && timeText(event.time) + ' '}{event.title}
                </button>)}
              </div>
            })}
          </div>
        </div>
      </section>
      <section className="home-agenda card" aria-label="선택한 날짜의 일정">
        <header>
          <div>
            <h2>{date.getMonth()+1}월 {date.getDate()}일 ({days[date.getDay()]})</h2>
            <small>{events.some(event => event.id === fresh?.id) ? '공지에서 일정이 연결되어 있어요.'
              : (key === dayKey(now) ? '오늘' : '이날') + ' 총 ' + events.length + '개의 일정이 있어요'}</small>
          </div>
          <div className="agenda-views">
            <button aria-label="분류별 보기" aria-pressed={!list} onClick={() => setList(false)}>▧</button>
            <button aria-label="시간순 보기" aria-pressed={list} onClick={() => setList(true)}>☷</button>
          </div>
        </header>
        <div className="agenda-content">
          {list ? (events.length ? events.map(eventRow) : <p>등록된 일정이 없습니다.</p>) :
            showGroups.map(kind => {
              const entries = events.filter(event => event.kind === kind)
              return <section key={kind} data-kind={kind}>
                <h3><i/>{labels[kind]}</h3>
                {entries.length ? entries.map(eventRow) : <p>등록된 일정이 없습니다.</p>}
              </section>
            })}
          {(error || !checked) && <p role="alert">{error || '일정 확인 상태를 불러오지 못했습니다.'}</p>}
        </div>
        <div className="agenda-actions">
          <button onClick={() => setEdit('new')}>+ 일정 추가</button>
          <small>Asia/Seoul · 모든 시간은 KST 기준</small>
        </div>
      </section>
      </div>
      </>}
    </div>}
    {edit && <ScheduleEditor current={edit === 'new' ? undefined : edit} date={key}
      initialKind={filter === '전체' ? '개인' : filter} lab={lab} projects={projects} userId={member.userId}
      close={() => setEdit(null)} commit={entry => {
        const rest = meetings.filter(item => edit === 'new' || item.id !== edit.id)
        save(entry ? [...rest, entry] : rest)
        if (entry) {
          setDate(new Date(entry.day + 'T12:00:00'))
          if (filter !== '전체' && filter !== entry.kind) setFilter('전체')
        }
        setEdit(null)
      }}/>}
  </div>
}
