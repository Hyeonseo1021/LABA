import { useState } from 'react'
import type { ReactNode } from 'react'
import { Dialog } from './AccountUI'
import type { Lab } from './accounts'
import type { Meeting } from './data'
import type { ActionItem, MeetingRecord } from './meetingRecords'
import { dateText, names, when } from './meetingRecords'
import go from './assets/meetings/go.png'

export type SessionProps = {
  record: MeetingRecord
  lab: Lab
  userId: string
  update: (changes: Partial<MeetingRecord>) => boolean
  back: () => void
}
type Close = { close: () => void }

export function Go({ mode }: { mode: 'live' | 'review' | 'saved' }) {
  return <span className={'meet-go ' + mode}><img src={go} alt=""/></span>
}

export function MeetingHeader({ record, lab, back, children }: SessionProps & { children: ReactNode }) {
  const live = record.stage === 'live'
  const review = record.stage === 'review'
  return <header className="meet-bar">
    <div className="meet-info">
      <span className="meet-status">{live ? '회의 진행 중' : '회의 종료'}</span>
      <h1 title={record.event.title}>{review ? '회의 마무리 체크리스트' : record.event.title}</h1>
      <p>{live ? names(record.event, lab) : review ? record.event.title : when(record.event)}</p>
    </div>
    <div className="meet-actions">{children}
      <button className="mb plain" onClick={back}>회의 일정으로</button>
    </div>
  </header>
}

export function MeetingDialog({ title, hint, children, close, cancel = '닫기', actions, submit }:
  Close & { title: string; hint?: string; children?: ReactNode; cancel?: string; actions?: ReactNode
    submit?: (data: FormData) => void }) {
  return <Dialog title={title} close={close}>
    <form className="meet-form" onSubmit={e => { e.preventDefault(); submit?.(new FormData(e.currentTarget)) }}>
      {hint && <p>{hint}</p>}
      {children && <div className="meet-fields">{children}</div>}
      <footer><button type="button" className="mb plain" onClick={close}>{cancel}</button>{actions}</footer>
    </form>
  </Dialog>
}

export function Details({ event, lab }: { event: Meeting; lab: Lab }) {
  return <div className="meet-details">
    <h3>{event.title}</h3>
    <p>일시<b>{when(event)}{event.endTime && ' – ' + event.endTime}</b></p>
    <p>참여자<b>{names(event, lab)}</b></p>
    {event.place && <p>{event.online ? '온라인 링크' : '장소'}<b>{event.place}</b></p>}
    {event.research && <p>관련 연구<b>{event.research}</b></p>}
    {event.memo && <p>메모<b>{event.memo}</b></p>}
  </div>
}

export function MeetingForm({ lab, initial, userId, mode, close, commit }: Close & {
  lab: Lab; initial: Meeting; userId: string; mode: 'create' | 'draft' | 'book'; commit: (event: Meeting) => void
}) {
  const [title, setTitle] = useState(initial.title)
  const [guests, setGuests] = useState(() => new Set([initial.ownerId, ...initial.guests ?? []]))
  const create = mode === 'create'
  return <MeetingDialog title={create ? '회의 만들기' : mode === 'draft' ? '다음 회의 초안' : '다음 회의 예약'}
    hint="회의 이름과 일시, 참여자를 선택하세요." close={close} cancel="취소"
    actions={<button className="mb primary" disabled={!title.trim()}>{mode === 'draft' ? '초안 저장' : '일정에 추가'}</button>}
    submit={form => {
      const place = String(form.get('place')).trim()
      commit({ ...initial, ownerId: userId, kind: form.get('kind') === '세미나' ? '세미나' : '미팅',
        title: title.trim(), day: String(form.get('day')), time: String(form.get('time')),
        place, online: /^https?:\/\//i.test(place),
        guests: lab.members.filter(p => p.userId !== userId && guests.has(p.userId)).map(p => p.userId) })
    }}>
    <label>회의 이름<input name="title" placeholder="회의 이름을 입력하세요" required maxLength={160}
      value={title} onChange={e => setTitle(e.target.value)}/></label>
    <div className="meet-split"><label>날짜<input name="day" type="date" required min="1900-01-01" max="9999-12-31" defaultValue={initial.day}/></label>
      <label>시간<input name="time" type="time" required defaultValue={initial.time}/></label></div>
    <fieldset><legend>참여자</legend><div className="meet-actions">
      {lab.members.map(person => <button type="button" key={person.userId}
        disabled={person.userId === userId} aria-pressed={person.userId === userId || guests.has(person.userId)}
        onClick={() => {
          const next = new Set(guests)
          if (next.has(person.userId)) next.delete(person.userId)
          else next.add(person.userId)
          setGuests(next)
        }}>{person.name}</button>)}
    </div></fieldset>
    <div className="meet-split place"><label>구분<select name="kind" defaultValue={initial.kind}><option>미팅</option><option>세미나</option></select></label>
      <label>장소 또는 링크 (선택)<input name="place" defaultValue={initial.place} maxLength={500}/></label></div>
  </MeetingDialog>
}

export function TaskInfo({ task }: { task: ActionItem }) {
  return <div className="meet-task">
    <h3>{task.title}</h3>
    <p>담당자 <b>{task.assignee || '미정'}</b>기한 <b title={task.due}>{task.due ? dateText(task.due) : '미정'}</b></p>
  </div>
}

export function TaskForm({ lab, task, close, commit }: Close & { lab: Lab; task?: ActionItem; commit: (task: ActionItem) => void }) {
  const [title, setTitle] = useState(task?.title ?? '')
  return <MeetingDialog title={task ? '후속 업무 수정' : '후속 업무 추가'} hint="업무 내용, 담당자와 기한을 정하세요."
    close={close} cancel="취소" actions={<button className="mb primary" disabled={!title.trim()}>변경 저장</button>}
    submit={form => commit({ title: title.trim(), assignee: String(form.get('assignee')), due: String(form.get('due')),
      done: task?.title === title.trim() && task.done })}>
    <label>업무 내용<input required value={title} maxLength={240} onChange={e => setTitle(e.target.value)}/></label>
    <label>담당자<select name="assignee" defaultValue={task?.assignee}>
      <option value="">미정</option>{lab.members.map(member => <option key={member.userId}>{member.name}</option>)}
    </select></label>
    <label>기한<input type="date" name="due" defaultValue={task?.due} min="1900-01-01" max="9999-12-31"/></label>
  </MeetingDialog>
}

export function Transcript({ notes }: Pick<MeetingRecord, 'notes'>) {
  return <div className="meet-transcript">
    {!notes.length && <p>아직 등록한 발언이 없어요.</p>}
    {notes.map((note, index) => <article key={index}>
      <b>{note.author}</b><small>{String(Math.floor(note.elapsed / 60)).padStart(2, '0')}:{String(note.elapsed % 60).padStart(2, '0')}</small>
      <p>{note.body}</p>
    </article>)}
  </div>
}
