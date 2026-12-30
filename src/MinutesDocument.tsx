import type { Lab } from './accounts'
import type { Meeting } from './data'
import type { MeetingRecord } from './meetingRecords'
import { meetingTasks, names, when } from './meetingRecords'
import { taskDirectory } from './taskFilters'
import './minutesDocument.css'

type Props = {
  readonly record: MeetingRecord
  readonly lab: Lab
  readonly previous?: Meeting
  readonly next?: Meeting
  readonly nextStatus?: string
}

function schedule(event: Meeting) {
  return event.day.slice(0, 4) + '년 ' + when(event) + (event.endTime ? ' – ' + event.endTime : '')
}

function timestamp(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':')
}

export function MinutesDocument({ record, lab, previous, next, nextStatus }: Props) {
  const { event, notes, decision } = record
  const tasks = meetingTasks(record)
  return <article className="minutes-document" lang="ko">
    <header>
      <div className="minutes-imprint"><strong>{lab.name}</strong><span>{event.kind} 회의록</span></div>
      <h1>{event.title}</h1>
      <dl>
        <div><dt>일시</dt><dd>{schedule(event)}</dd></div>
        <div><dt>{event.online ? '온라인 링크' : '장소'}</dt><dd>{event.place || '미정'}</dd></div>
        <div><dt>관련 연구</dt><dd>{event.research || '연결된 연구 없음'}</dd></div>
        <div><dt>참여자</dt><dd>{names(event, lab)}</dd></div>
        {event.memo && <div><dt>메모</dt><dd>{event.memo}</dd></div>}
      </dl>
    </header>
    <section>
      <h2>결정 사항</h2>
      <p>{decision || '기록된 결정 사항이 없습니다.'}</p>
    </section>
    <section>
      <h2>후속 업무{tasks.length > 0 && <small>완료 {tasks.filter(task => task.done).length} / 전체 {tasks.length}</small>}</h2>
      {tasks.length ? <table>
        <thead><tr><th>업무 내용</th><th>담당자</th><th>기한</th><th>상태</th></tr></thead>
        <tbody>{taskDirectory(lab.members, tasks).rows.map(({ task, index, label }) => <tr key={index}>
          <td>{task.title}</td><td>{label}</td><td>{task.due || '미정'}</td>
          <td>{task.done ? '완료' : '미완료'}</td>
        </tr>)}</tbody>
      </table> : <p>등록된 후속 업무가 없습니다.</p>}
    </section>
    {(previous || next || nextStatus) && <section>
      <h2>연결된 회의</h2>
      <dl>
        {previous && <div><dt>이전 회의</dt><dd>{previous.title} · {schedule(previous)}</dd></div>}
        {(next || nextStatus) && <div><dt>다음 회의</dt><dd>
          {nextStatus && <b>{nextStatus}</b>}{next && <>{next.title} · {schedule(next)}</>}
        </dd></div>}
      </dl>
    </section>}
    <section>
      <h2>대화 기록{notes.length > 0 && <small>발언 {notes.length}건</small>}</h2>
      {notes.length ? notes.map((note, index) => <div className="minutes-speech" key={index}>
        <h3>{note.author}<small>{timestamp(note.elapsed)}</small></h3>
        <p>{note.body}</p>
      </div>) : <p>기록된 발언이 없습니다.</p>}
    </section>
  </article>
}
