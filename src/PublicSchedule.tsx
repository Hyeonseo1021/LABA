import { useState } from 'react'
import type { Lab, Member } from './accounts'
import type { Meeting, Project } from './data'
import { freeSlots, publicEvents } from './member'
import { dayKey, days, eventsFor, labels, monthCells, shiftMonth } from './schedule'
import ScheduleEditor from './ScheduleEditor'

type Props = {
  lab: Lab; userId: string; person: Member; meetings: Meeting[]; projects: Project[]; now: Date
  save: (meetings: Meeting[]) => void
}
type Slot = { day: string; time?: string; endTime?: string; guests: string[] }

// 선택한 멤버의 공개 일정. 멤버를 바꾸면 key가 달라져 처음 상태로 돌아간다.
export default function PublicSchedule({ lab, userId, person, meetings, projects, now, save }: Props) {
  const [month, setMonth] = useState(now)
  const [extra, setExtra] = useState<string[]>([])
  const [edit, setEdit] = useState<Meeting | Slot>()
  const events = publicEvents(meetings, person.userId)
  const base = [...new Set([userId, person.userId])]
  const people = [...new Set([...base, ...extra])]
  const name = (id: string) => lab.members.find(item => item.userId === id)?.name ?? ''
  const others = lab.members.filter(item => !people.includes(item.userId))
  const slots = freeSlots(meetings, people, now)
  const current = edit && 'id' in edit ? edit : undefined
  const slot = edit && !('id' in edit) ? edit : undefined
  const short = (day: string) => Number(day.slice(5, 7)) + '.' + Number(day.slice(8))

  // 달의 앞뒤 빈칸도 이전 달, 다음 달 날짜로 채운다.
  const leading = new Date(month.getFullYear(), month.getMonth(), 1).getDay()
  const cells = monthCells(month).map((_, index) => new Date(month.getFullYear(), month.getMonth(), index - leading + 1))

  return <div className="member-schedule">
    <section className="member-calendar card" aria-label={person.name + ' 공개 일정'}>
      <header>
        <button aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <h2>{month.getFullYear()}년 {month.getMonth() + 1}월</h2>
        <button aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        <button className="button dark" onClick={() => setEdit({ day: dayKey(now), guests: base })}>회의 등록</button>
      </header>
      <div className="member-legend">
        <span data-kind="세미나"><i/>{labels.세미나}</span><span data-kind="미팅"><i/>{labels.미팅}</span>
      </div>
      <div className="member-days">
        {days.map(day => <span key={day}>{day}</span>)}
        {cells.map(date => <div key={dayKey(date)} data-outside={date.getMonth() !== month.getMonth()}>
          <small aria-current={dayKey(date) === dayKey(now) ? 'date' : undefined}>{date.getDate()}</small>
          {date.getMonth() === month.getMonth() && eventsFor(events, date).map(event => <button key={event.id}
            data-kind={event.kind} title={event.time + ' ' + event.title} onClick={() => setEdit(event)}>{event.title}</button>)}
        </div>)}
      </div>
    </section>

    <section className="member-slots card">
      <h3>이번 주 회의 가능<br/>시간 추천 TOP 3</h3>
      <div className="member-people">
        {people.map(id => base.includes(id) ? <span key={id}>{name(id)}</span>
          : <button key={id} aria-label={name(id) + ' 빼기'} onClick={() => setExtra(extra.filter(item => item !== id))}>{name(id)} ×</button>)}
      </div>
      {!!others.length && <select aria-label="함께할 멤버 추가" value="" onChange={e => setExtra([...extra, e.target.value])}>
        <option value="">+ 멤버 추가</option>
        {others.map(item => <option key={item.userId} value={item.userId}>{item.name}</option>)}
      </select>}
      {slots.length ? <>
        <ol>
          {slots.map((item, index) => <li key={item.day + item.time}>
            <button onClick={() => setEdit({ ...item, guests: people })}>
              <b>{index + 1}</b>
              <span>
                <strong>{days[new Date(item.day + 'T12:00:00').getDay()]}요일 {short(item.day)}</strong>
                <small>{item.time}–{item.endTime}</small>
              </span>
            </button>
          </li>)}
        </ol>
        <button className="button dark" onClick={() => setEdit({ ...slots[0], guests: people })}>추천 시간으로 회의 잡기</button>
      </> : <p>이번 주 평일에 남은 빈 시간이 없어요.</p>}
      <small>앱에 등록된 일정 기준이에요. 수업·개인 일정은 확인해 주세요.</small>
    </section>

    {edit && <ScheduleEditor current={current} initialKind="미팅" date={slot?.day ?? dayKey(now)}
      preset={slot}
      lab={lab} projects={projects} userId={userId} close={() => setEdit(undefined)} commit={entry => {
        const rest = meetings.filter(item => item.id !== current?.id)
        save(entry ? [...rest, entry] : rest)
        if (entry) setMonth(new Date(entry.day + 'T12:00:00'))
        setEdit(undefined)
      }}/>}
  </div>
}
