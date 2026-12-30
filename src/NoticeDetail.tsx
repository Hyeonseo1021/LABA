import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { Lab, Member } from './accounts'
import { Dialog } from './AccountUI'
import { commentList } from './dashboardStore'
import type { Notice } from './dashboardStore'
import type { Meeting } from './data'
import { linkedEvents } from './noticeEvent'
import type { EventInput } from './noticeEvent'
import { days, groups, labels } from './schedule'
import { useList } from './useList'

type Props = {
  notice: Notice
  lab: Lab
  member: Member
  meetings: Meeting[]
  now: Date
  written: string
  back: () => void
  edit: () => void
  remove: () => void
  add: (input: EventInput) => Promise<boolean>
  show: (meeting: Meeting) => void
}

function ago(iso: string, now: Date) {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60000)
  if (minutes < 1) return '방금'
  if (minutes < 60) return minutes + '분 전'
  if (minutes < 1440) return Math.floor(minutes / 60) + '시간 전'
  return new Date(iso).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })
}

function eventDate(day: string) {
  const date = new Date(day + 'T12:00:00')
  return date.getMonth() + 1 + '월 ' + date.getDate() + '일 ' + days[date.getDay()] + '요일'
}

function AddDialog({ notice, close, add }: { notice: Notice; close: () => void; add: Props['add'] }) {
  const [kind, setKind] = useState<Meeting['kind']>('세미나')
  const [reminder, setReminder] = useState<number | undefined>(60)
  const [error, report] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const field = (name: string) => String(fields.get(name) ?? '').trim()
    const input = { title: field('title'), day: field('day'), time: field('time'), endTime: field('endTime'),
      place: notice.eventPlace ?? '', kind, reminder }
    if (!input.title || !input.day || !input.time) return report('제목, 날짜, 시작 시간을 입력해 주세요.')
    if (input.endTime && input.time >= input.endTime) return report('종료 시간은 시작 시간보다 늦어야 합니다.')
    if (await add(input)) close()
    else report('일정을 저장하지 못했습니다. 저장 공간을 확인해 주세요.')
  }
  return <Dialog title="캘린더에 일정 추가" close={close}>
    <form className="schedule-editor" onSubmit={submit} noValidate>
      <p>공지의 관련 일정으로 내용을 채웠어요. 확인해 주세요.</p>
      <fieldset>
        <label className="field">일정 제목<input autoFocus name="title" defaultValue={notice.title} maxLength={100}/></label>
        <div className="schedule-dates">
          <label className="field">날짜<input name="day" type="date" min="1900-01-01" max="9999-12-31" defaultValue={notice.eventDay}/></label>
          <label className="field">시작 시간<input name="time" type="time" defaultValue={notice.eventTime}/></label>
          <label className="field">종료 시간<input name="endTime" type="time" defaultValue={notice.eventEnd}/></label>
        </div>
        <div className="field">카테고리
          <div className="schedule-options">{groups.map(value => <button type="button" key={value}
            aria-pressed={kind === value} onClick={() => setKind(value)}>{labels[value]}</button>)}</div>
        </div>
        <div className="field">알림
          <div className="schedule-options">{[10, 60, 1440].map((minutes, index) =>
            <button type="button" key={minutes} aria-pressed={reminder === minutes}
              onClick={() => setReminder(reminder === minutes ? undefined : minutes)}>
              {['10분 전', '1시간 전', '하루 전'][index]}</button>)}</div>
        </div>
        <small>원본 공지 제목도 일정 메모에 함께 저장됩니다.</small>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" className="button" onClick={close}>취소</button>
        <button className="button dark">추가</button>
      </footer>
    </form>
  </Dialog>
}

export default function NoticeDetail({ notice, lab, member, meetings, now, written, back, edit, remove, add, show }: Props) {
  const list = useMemo(() => commentList(lab.id), [lab.id])
  const comments = useList(list)
  const [adding, setAdding] = useState(false)
  const [menu, setMenu] = useState(false)
  const manager = member.role !== '구성원'
  const linked = linkedEvents(notice, meetings)[0]
  const readers = lab.members.filter(person => notice.read.includes(person.userId))
  const own = comments.items.filter(comment => comment.noticeId === notice.id)

  async function write(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget // 저장을 기다린 뒤에는 event.currentTarget이 비어 있다.
    const body = String(new FormData(form).get('comment') ?? '').trim()
    if (!body) return
    if (await comments.put({ id: crypto.randomUUID(), noticeId: notice.id, authorId: member.userId, author: member.name,
      body, createdAt: new Date().toISOString() })) form.reset()
  }

  return <>
    <h1>공지 상세</h1>
    <div className="notice-columns">
      <div className="notice-main">
        <article className="notice-article card">
          <div className="notice-tags">
            <span className="notice-badge" data-urgent={!!notice.urgent}>{notice.urgent ? '긴급' : '일반'}</span>
            {notice.category && <span className="notice-badge plain">{notice.category}</span>}
            {notice.pinned && <small>⚑ 상단 고정</small>}
            {manager && <div className="notice-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false) }}
              onKeyDown={e => { if (e.key === 'Escape') setMenu(false) }}>
              <button aria-label="공지 메뉴" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
              {menu && <div><button onClick={edit}>수정</button><button onClick={remove}>삭제</button></div>}
            </div>}
          </div>
          <h2>{notice.title}</h2>
          <div className="notice-byline">
            <i>{notice.author.slice(0, 1)}</i><strong>{notice.author}</strong>
            <small>{written}{written && ' · '}조회 {notice.read.length}</small>
          </div>
          <div className="notice-content">
            {notice.body.split('\n').map((line, index) =>
              <p key={index} data-when={/^[\s•\-*·]*일시\s*[:：]/.test(line) || undefined}>{line || ' '}</p>)}
          </div>
          {!!notice.attachments?.length && <div className="notice-attachments">
            <strong>첨부파일 {notice.attachments.length}</strong>
            {notice.attachments.map(name => <div className="notice-file" key={name}>
              <b>{(name.split('.').pop() ?? '').slice(0, 4).toUpperCase()}</b><span>{name}</span>
              <small>파일 저장 준비 중</small>
            </div>)}
          </div>}
          <footer>
            <button onClick={back}>← 목록으로</button>
            {manager && <><button onClick={edit}>수정</button><button className="danger-text" onClick={remove}>삭제</button></>}
          </footer>
        </article>

        <section className="notice-comments card" aria-label="댓글">
          <h2>댓글 {own.length}</h2>
          {comments.failed && <p role="alert">저장된 댓글을 읽을 수 없습니다.</p>}
          <ul>{own.map(comment => <li key={comment.id}>
            <i>{comment.author.slice(0, 1)}</i>
            <div><strong>{comment.author}</strong><small>{ago(comment.createdAt, now)}</small><p>{comment.body}</p></div>
            {comment.authorId === member.userId && <button aria-label="내 댓글 삭제" onClick={() => void comments.remove(comment.id)}>삭제</button>}
          </li>)}</ul>
          <form onSubmit={write}>
            <input name="comment" aria-label="댓글" placeholder="댓글을 입력하세요" maxLength={1000} autoComplete="off"/>
            <button disabled={!comments.ready}>등록</button>
          </form>
          {comments.message && <p role="alert">{comments.message}</p>}
        </section>
      </div>

      <aside className="notice-side">
        <section className="notice-related card">
          <h2><span aria-hidden="true">▦</span>관련 일정</h2>
          {notice.eventDay ? <>
            <p className="related-day">{eventDate(notice.eventDay)}</p>
            <strong>{notice.title}</strong>
            {notice.eventTime && <p>{notice.eventTime}{notice.eventEnd && ' – ' + notice.eventEnd}</p>}
            {notice.eventPlace && <p>{notice.eventPlace}</p>}
          </> : !linked && <p>등록된 관련 일정이 없습니다.</p>}
          {linked ? <button className="related-action" onClick={() => show(linked)}>▦ 캘린더에서 보기</button>
            : notice.eventDay && <button className="related-action" onClick={() => setAdding(true)}>▦ 캘린더에 추가</button>}
        </section>
        <section className="notice-audience card">
          <h2>공지 대상</h2>
          <p>전체 랩 구성원 · {lab.members.length}명</p>
          <div>
            {lab.members.slice(0, 5).map(person => <i key={person.userId} title={person.name}>{person.name.slice(0, 1)}</i>)}
            {lab.members.length > 5 && <span>+{lab.members.length - 5}</span>}
          </div>
          <small>읽음 {readers.length}명 / {lab.members.length}명</small>
        </section>
      </aside>
    </div>
    {adding && <AddDialog notice={notice} close={() => setAdding(false)} add={add}/>}
  </>
}
