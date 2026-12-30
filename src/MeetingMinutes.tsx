import { useState } from 'react'
import type { Meeting } from './data'
import { meetingTasks, newDraft, when } from './meetingRecords'
import type { MeetingRecord } from './meetingRecords'
import type { SessionProps } from './MeetingUI'
import type { MeetingResources } from './MeetingSetup'
import { Details, Go, MeetingDialog, MeetingForm, MeetingHeader, Transcript } from './MeetingUI'
import { MeetingTasks } from './MeetingTasks'
import { taskDirectory } from './taskFilters'
import { MinutesExport } from './MinutesExport'

type Props = SessionProps & MeetingResources & {
  readonly meetings: readonly Meeting[]
  readonly book: (event: Meeting) => boolean
  readonly nextRecord?: MeetingRecord
  readonly openRecord: (id: string) => void
  readonly agenda: () => void
}
type Popup = 'decision' | 'name' | 'transcript' | 'book' | 'booked' | 'finish'
const linkedStatus = { live: '진행 중', review: '마무리 중', saved: '회의록 저장 완료' } as const

export default function MeetingMinutes(props: Props) {
  const { record, update, lab, userId, meetings, book, previous, nextRecord, openRecord, agenda } = props
  const { event, notes, decision, draft, reviewed, confirmed, deferred } = record
  const pending = taskDirectory(lab.members, meetingTasks(record)).rows.filter(({ task }) => !task.done)
  const [popup, show] = useState<Popup>()
  const [title, rename] = useState(event.title)
  const [text, edit] = useState(decision)
  const [checklistOpen, setChecklistOpen] = useState(false)
  const review = record.stage === 'review' || checklistOpen
  const booked = meetings.find(m => m.followUpFor === record.id)
  const nextMeeting = nextRecord?.event ?? booked ?? draft
  const nextStatus = nextRecord ? linkedStatus[nextRecord.stage] : booked ? '예약 완료' : deferred ? '보류 중' : draft ? '초안' : undefined
  const close = () => show(undefined)
  const schedule = () => show(booked ? 'booked' : 'book')
  const nextAction = nextRecord
    ? <button className="mb primary" onClick={() => openRecord(nextRecord.id)}>
        {nextRecord.stage === 'live' ? '다음 회의 이어하기' : '다음 회의록 보기'}
      </button>
    : <button className={review ? 'mb' : 'mb primary'} onClick={schedule}>
        {booked ? '예약 내역 보기' : review ? '일정 확인 · 예약' : '다음 회의 예약'}
      </button>
  const changeDecision = () => { edit(decision); show('decision') }
  function showMinutes() {
    if (record.stage === 'review' && !update({ stage: 'saved' })) return
    setChecklistOpen(false)
    close()
  }

  return <>
    <MeetingHeader {...props} review={review}>
      {!review && <MinutesExport record={record} lab={lab} previous={previous?.event} next={nextMeeting} nextStatus={nextStatus}/>}
      {!review && <button className="mb" onClick={() => setChecklistOpen(true)}>마무리 체크리스트</button>}
    </MeetingHeader>
    {review ? <div className="meet-grid review">
      <section className="meet-checklist">
        <article className="meet-card">
          <header><h3>회의록 검토</h3><b>{reviewed ? '검토 완료' : '미확인'}</b></header>
          <p>{decision || (notes.length ? '발언 ' + notes.length + '건을 검토하고 결정 사항을 기록하세요.' : '기록된 결정 사항이 없어요.')}</p>
          <div className="meet-actions">
            <button className="mb" onClick={changeDecision}>회의록 읽기 · 수정</button>
            <button className="mb" aria-pressed={!!reviewed} onClick={() => update({ reviewed: !reviewed })}>{reviewed ? '검토 취소' : '검토 완료'}</button>
          </div>
        </article>
        <article className="meet-card">
          <header><h3>회의 이름 확인</h3><b>{confirmed ? '확인 완료' : '미확인'}</b></header>
          <p>{event.title}</p>
          <div className="meet-actions">
            <button className="mb" onClick={() => { rename(event.title); show('name') }}>이름 수정</button>
            <button className="mb" aria-pressed={!!confirmed} onClick={() => update({ confirmed: !confirmed })}>{confirmed ? '확인 취소' : '이 이름으로 확인'}</button>
          </div>
        </article>
        <article className="meet-card">
          <header><h3>다음 회의 일정</h3><b>{nextStatus ?? '미확인'}</b></header>
          <p>{nextMeeting ? when(nextMeeting) + ' · ' + nextMeeting.title : deferred ? '일시 미정' : '아직 정해진 다음 일정이 없어요.'}</p>
          {nextMeeting?.research && <p className="meet-study" title={nextMeeting.research}>{nextMeeting.research}</p>}
          <div className="meet-actions">
            {nextAction}
            {!booked && !nextRecord && <button className="mb" aria-pressed={!!deferred} onClick={() => update({ deferred: !deferred })}>{deferred ? '보류 취소' : '다음에 정하기'}</button>}
          </div>
        </article>
        <button className="mb primary" onClick={showMinutes}>회의록으로 이동</button>
      </section>
      <aside className="meet-card meet-guide">
        <Go mode="review"/>
        <h2>회의를 마쳤어요.</h2>
        <p>기록을 검토하고 회의 이름을 확인하세요. <br/>다음 일정은 지금 예약하거나 <br/>나중에 정할 수 있어요.</p>
        <b>체크한 내용은 회의별로 저장돼요.</b>
        {previous && <button className="mb plain" onClick={() => openRecord(previous.id)}>이전 회의록 보기</button>}
      </aside>
    </div> : <div className="meet-grid saved">
      <section className="meet-card meet-minutes">
        <header><h2>회의록</h2><button className="mb plain" onClick={changeDecision}>회의록 수정</button></header>
        <p>{event.research || '연구 미지정'} · {event.kind}</p>
        <div className="meet-scroll">
          <section className="minutes-decision">
            <div><b>결정 사항</b>
              <button className="meet-link" onClick={() => show('transcript')}>대화 기록 보기</button>
            </div>
            <h3>{decision || '기록된 결정 사항이 없어요.'}</h3>
          </section>
          <MeetingTasks {...props}/>
        </div>
      </section>
      <aside className="meet-card meet-next">
        <header><h2>다음 회의</h2><Go mode="saved"/></header>
        {nextStatus ? <>
          <h2>{nextMeeting?.title ?? '일정이 정해지면 예약하세요.'}</h2>
          <p><b>{nextStatus}</b> · {nextMeeting ? when(nextMeeting) : '일시 미정'}</p>
        </> : <>
          <h2>후속 업무를 이어 논의할<br/>일정을 잡으세요.</h2>
          <p>현재 회의의 참여자를 불러와<br/>다음 일정을 만들 수 있어요.</p>
        </>}
        {nextAction}
        {previous && <section className="minutes-previous">
          <b>이전 회의</b><strong>{previous.event.title}</strong>
          <small>{previous.event.day} · {previous.event.time}</small>
          <button className="mb plain" onClick={() => openRecord(previous.id)}>이전 회의록 보기</button>
        </section>}
        <section className="minutes-pending">
          <b>이어갈 안건{pending.length > 0 && ' · ' + pending.length + '건'}</b>
          {pending.length ? pending.map(({ task, index, label }) => <article key={index}>
            <h3>{task.title}</h3><small>담당자 {label} · {task.due || '기한 미정'}</small>
          </article>) : <h3>남은 후속 업무가 없어요.</h3>}
        </section>
      </aside>
    </div>}
    {popup === 'name' && <MeetingDialog title="회의 이름 수정" hint="지난 회의 목록에 표시할 이름이에요."
      cancel="취소" close={close} actions={<button className="mb primary" disabled={!title.trim()}>이름 저장</button>}
      submit={() => {
        const next = title.trim()
        if (next === event.title || update({ event: { ...event, title: next }, confirmed: false })) close()
      }}>
      <label>회의 이름<input required value={title} onChange={e => rename(e.target.value)} maxLength={160}/></label>
    </MeetingDialog>}
    {popup === 'decision' && <MeetingDialog title="회의록 수정" hint="결정 사항을 검토하고 수정본을 저장하세요."
      cancel="취소" close={close} actions={<button className="mb primary">수정본 저장</button>}
      submit={() => {
        const next = text.trim()
        if (next === decision || update({ decision: next, reviewed: false })) close()
      }}>
      <label>결정 사항<textarea rows={4} value={text} onChange={e => edit(e.target.value)} placeholder="결정 사항을 작성하세요."/></label>
      {notes.length > 0 && <><b>발언을 선택해 결정 사항에 추가하세요.</b>
        <div className="meet-excerpts">{notes.map((note, i) =>
          <button type="button" key={i} onClick={() => edit([text.trim(), note.body].filter(Boolean).join('\n'))}>
            <b>{note.author}</b> {note.body}
          </button>)}</div></>}
    </MeetingDialog>}
    {popup === 'transcript' && <MeetingDialog title="대화 기록" hint={event.title} close={close}><Transcript notes={notes}/></MeetingDialog>}
    {popup === 'book' && <MeetingForm lab={lab} userId={userId} initial={draft ?? newDraft(record, userId)} mode="book"
      projects={props.projects} items={props.items}
      commit={event => { if (book(event)) show(record.stage === 'review' ? 'finish' : 'booked') }} close={close}/>}
    {popup === 'finish' && booked && <MeetingDialog title="다음 회의를 예약했어요." hint="현재 회의록을 완료할까요?"
      cancel="검토 계속하기" close={close}
      actions={<button className="mb primary" type="button" onClick={e => {
        if (e.detail < 2) showMinutes()
      }}>회의록 완료</button>}>
      <Details event={booked} lab={lab}/>
    </MeetingDialog>}
    {popup === 'booked' && booked && <MeetingDialog title="예약한 다음 회의" close={close}
      actions={<button className="mb primary" type="button" onClick={agenda}>회의 일정으로</button>}>
      <Details event={booked} lab={lab}/>
    </MeetingDialog>}
  </>
}
