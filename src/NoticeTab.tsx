import { useEffect, useMemo, useState } from 'react'
import type { Lab, Member } from './accounts'
import { Dialog } from './AccountUI'
import { noticeList } from './dashboardStore'
import type { Notice } from './dashboardStore'
import type { Meeting } from './data'
import { chips, filterNotices, heading, pageNumbers, pageSize, sortNotices, sorts, upcoming, visibleNotices, weekSummary } from './notice'
import type { Chip, NoticeSort } from './notice'
import NoticeDetail from './NoticeDetail'
import NoticeEditor from './NoticeEditor'
import { linkedEvents, noticeEvent } from './noticeEvent'
import type { EventInput } from './noticeEvent'
import { dayKey, days } from './schedule'
import { useList } from './useList'
import './notice.css'

type Props = {
  lab: Lab
  member: Member
  now: Date
  meetings: Meeting[]
  saveMeetings: (next: Meeting[]) => void
  initial?: string // 처음에 열 공지
  openCalendar: () => void
  showEvent: (meeting: Meeting, noticeId: string, added: boolean) => void
}

const two = (value: number) => String(value).padStart(2, '0')
const shortDay = (key: string) => key.slice(5).replace('-', '.')

export default function NoticeTab({ lab, member, now, meetings, saveMeetings, initial, openCalendar, showEvent }: Props) {
  const list = useMemo(() => noticeList(lab.id), [lab.id])
  const notices = useList(list)
  const [chip, setChip] = useState<Chip>('전체')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<NoticeSort>('new')
  const [page, setPage] = useState(1)
  const [writing, setWriting] = useState<Notice | 'new'>()
  const [reading, setReading] = useState(initial)
  const [menu, setMenu] = useState<string>()
  const [removing, setRemoving] = useState<Notice>()
  const [removed, setRemoved] = useState<{ notice: Notice; at: number; events: Meeting[] }>()
  const [withEvents, setWithEvents] = useState(false)
  const [problem, setProblem] = useState('')
  const manager = member.role !== '구성원'
  const today = dayKey(now)

  useEffect(() => {
    if (!removed) return
    const timer = window.setTimeout(() => setRemoved(undefined), 8000)
    return () => window.clearTimeout(timer)
  }, [removed])

  const unseen = notices.items.find(notice => notice.id === reading && !notice.draft && !notice.read.includes(member.userId))
  useEffect(() => {
    if (unseen) void notices.put({ ...unseen, read: [...unseen.read, member.userId] })
  }, [unseen?.id])

  if (notices.failed) return <p className="home-status card" role="alert">저장된 목록을 읽을 수 없습니다.</p>
  if (!notices.ready) return <p className="home-status card" role="status">불러오는 중…</p>

  // 일정 저장에 실패해도 화면이 멈추지 않게 한다.
  function store(next: Meeting[]) {
    try {
      saveMeetings(next)
      setProblem('')
      return true
    } catch {
      setProblem('캘린더 일정을 저장하지 못했습니다. 저장 공간을 확인해 주세요.')
      return false
    }
  }
  async function save(notice: Notice, register: boolean) {
    if (!register) return notices.put(notice)
    const linked = linkedEvents(notice, meetings)
    const input = { title: notice.title, day: notice.eventDay!, time: notice.eventTime!, endTime: notice.eventEnd ?? '',
      place: notice.eventPlace ?? '' }
    if (linked.length) {
      if (!await notices.put(notice)) return false
      store(meetings.map(item => linked.includes(item) && item.ownerId === member.userId ? { ...item, ...input } : item))
      return true
    }
    const id = crypto.randomUUID()
    // 공지를 먼저 저장한다. 일정 저장이 실패하면 연결 번호만 남고 화면에는 '추가' 버튼이 다시 보인다.
    if (!await notices.put({ ...notice, meetingIds: [...notice.meetingIds ?? [], id] })) return false
    store([...meetings, noticeEvent(id, member.userId, heading(notice), { ...input, kind: '세미나' })])
    return true
  }
  async function addEvent(notice: Notice, input: EventInput) {
    const event = noticeEvent(crypto.randomUUID(), member.userId, heading(notice), input)
    if (!store([...meetings, event])) return false
    await notices.put({ ...notice, meetingIds: [...notice.meetingIds ?? [], event.id] })
    showEvent(event, notice.id, true)
    return true
  }

  if (writing) return <div className="notice-page">
    <NoticeEditor current={writing === 'new' ? undefined : writing} authorId={member.userId} author={member.name}
      memberCount={lab.members.length} message={notices.message || problem} report={notices.report} save={save}
      linked={writing !== 'new' && linkedEvents(writing, meetings).length > 0}
      close={() => { notices.report(''); setWriting(undefined) }}/>
  </div>

  const mine = visibleNotices(notices.items, member.userId)
  const found = sortNotices(filterNotices(mine, chip, query), sort)
  const pinned = found.filter(notice => notice.pinned && !notice.draft)
  const rows = found.filter(notice => !pinned.includes(notice))
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pages)
  const shown = rows.slice((current - 1) * pageSize, current * pageSize)
  const summary = weekSummary(mine, member.userId, now)
  const events = upcoming(mine, today)
  const opened = mine.find(notice => notice.id === reading && !notice.draft)
  // 함께 지울 수 있는 것은 내가 추가한 일정뿐이다.
  const connected = removing ? linkedEvents(removing, meetings) : []
  const deletable = connected.filter(meeting => meeting.ownerId === member.userId)

  function open(notice: Notice) {
    setMenu(undefined)
    if (notice.draft) return setWriting(notice)
    setReading(notice.id)
  }
  function askRemove(notice: Notice) {
    setMenu(undefined)
    setWithEvents(false)
    setRemoving(notice)
  }
  async function remove(notice: Notice) {
    const at = notices.items.findIndex(item => item.id === notice.id)
    const events = withEvents ? deletable : []
    setRemoving(undefined)
    if (!await notices.remove(notice.id)) return
    const gone = events.length && store(meetings.filter(item => !events.includes(item))) ? events : []
    setRemoved({ notice, at, events: gone })
    setReading(undefined)
  }
  async function undo() {
    if (!removed || !await notices.put(removed.notice, removed.at)) return
    if (removed.events.length) store([...meetings, ...removed.events])
    setRemoved(undefined)
  }
  const toast = removed && <div className="notice-toast" role="status">
    <span>✓</span><p>공지가 삭제되었습니다</p>
    <button onClick={undo}>· 실행 취소</button>
    <button aria-label="알림 닫기" onClick={() => setRemoved(undefined)}>×</button>
  </div>
  const written = (notice: Notice) => {
    if (!notice.createdAt) return ''
    const date = new Date(notice.createdAt)
    const time = two(date.getHours()) + ':' + two(date.getMinutes())
    return (dayKey(date) === today ? '오늘' : shortDay(dayKey(date))) + ' ' + time
  }
  const badge = (notice: Notice) => <span className="notice-badge" data-urgent={!!notice.urgent}>{notice.urgent ? '긴급' : '일반'}</span>

  const deleteDialog = removing && <Dialog title="이 공지를 삭제하시겠습니까?" close={() => setRemoving(undefined)}>
    <div className="notice-delete">
      <p>삭제한 공지는 목록에서 사라집니다.</p>
      <div><strong>{heading(removing)}</strong><small>{removing.author} · {written(removing)}</small></div>
      <label><input type="checkbox" checked={withEvents} disabled={!deletable.length} onChange={e => setWithEvents(e.target.checked)}/> 연결된 캘린더 일정도 함께 삭제</label>
      {!connected.length ? <small>연결된 일정이 없어요.</small>
        : connected.length > deletable.length && <small>다른 사람이 추가한 일정 {connected.length - deletable.length}개는 남아요.</small>}
      <footer>
        <button className="button" onClick={() => setRemoving(undefined)}>취소</button>
        <button className="button danger" onClick={() => void remove(removing)}>삭제</button>
      </footer>
    </div>
  </Dialog>

  if (opened) return <div className="notice-page">
    <NoticeDetail key={opened.id} notice={opened} lab={lab} member={member} meetings={meetings} now={now} written={written(opened)}
      back={() => setReading(undefined)} edit={() => setWriting(opened)} remove={() => askRemove(opened)}
      add={input => addEvent(opened, input)} show={meeting => showEvent(meeting, opened.id, false)}/>
    {problem && <p role="alert">{problem}</p>}
    {deleteDialog}
  </div>

  return <div className="notice-page">
    <h1>공지사항</h1>
    <div className="notice-columns">
      <div className="notice-main">
        <div className="notice-search">
          <label><span aria-hidden="true">⌕</span><input type="search" aria-label="공지 검색" placeholder="제목, 내용, 작성자를 검색하세요"
            value={query} onChange={e => { setQuery(e.target.value); setPage(1) }}/></label>
          <select aria-label="정렬" value={sort} onChange={e => { setSort(e.target.value as NoticeSort); setPage(1) }}>
            {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {manager && <button className="notice-write" onClick={() => { notices.report(''); setWriting('new') }}>+ 공지 작성</button>}
        </div>
        <div className="notice-chips">
          {chips.map(value => <button key={value} aria-pressed={chip === value} onClick={() => { setChip(value); setPage(1) }}>{value}</button>)}
          <small>총 {found.length}개 공지</small>
        </div>

        {!!pinned.length && <section className="notice-pinned card" aria-label="고정 공지">
          <h2><span aria-hidden="true">📌</span>고정 공지</h2>
          {pinned.map(notice => <button key={notice.id} data-unread={!notice.read.includes(member.userId)} onClick={() => open(notice)}>
            {badge(notice)}<span>{heading(notice)}</span>
            {notice.eventDay && <small>{shortDay(notice.eventDay)}</small>}
          </button>)}
        </section>}

        <section className="notice-list card" aria-label="공지 목록">
          <ul>
            {shown.map(notice => <li key={notice.id}>
              {badge(notice)}
              <button className="notice-open" data-unread={!notice.draft && !notice.read.includes(member.userId)} onClick={() => open(notice)}>
                <span>{notice.draft && <em>임시저장</em>}{heading(notice)}</span>
                <small>
                  <span><i/>{notice.author}</span>
                  <span>{written(notice)}</span>
                  <span>조회 {notice.read.length}</span>
                  {!!notice.attachments?.length && <span>📎 {notice.attachments.length}</span>}
                </small>
              </button>
              {notice.eventDay && <span className="notice-date">▦ {shortDay(notice.eventDay)}</span>}
              {manager && <div className="notice-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(undefined) }}
                onKeyDown={e => { if (e.key === 'Escape') setMenu(undefined) }}>
                <button aria-label={notice.title + ' 메뉴'} aria-expanded={menu === notice.id}
                  onClick={() => setMenu(menu === notice.id ? undefined : notice.id)}>⋯</button>
                {menu === notice.id && <div>
                  <button onClick={() => { setMenu(undefined); setWriting(notice) }}>수정</button>
                  <button onClick={() => askRemove(notice)}>삭제</button>
                </div>}
              </div>}
            </li>)}
            {!shown.length && <li className="notice-empty">{!mine.length ? '등록된 공지가 없습니다.'
              : !found.length ? '조건에 맞는 공지가 없습니다.' : '고정 공지 외의 공지가 없습니다.'}</li>}
          </ul>
          <footer>
            <small>{rows.length ? (current - 1) * pageSize + 1 : 0}-{(current - 1) * pageSize + shown.length} / {rows.length}개</small>
            <nav aria-label="페이지">
              <button aria-label="이전 페이지" disabled={current === 1} onClick={() => setPage(current - 1)}>‹</button>
              {pageNumbers(current, pages).map((value, index) => value === '…' ? <span key={'gap' + index}>…</span>
                : <button key={value} aria-current={value === current ? 'page' : undefined} onClick={() => setPage(value)}>{value}</button>)}
              <button aria-label="다음 페이지" disabled={current === pages} onClick={() => setPage(current + 1)}>›</button>
            </nav>
          </footer>
          {toast}
        </section>
        {(notices.message || problem) && <p role="alert">{notices.message || problem}</p>}
      </div>

      <aside className="notice-side">
        <section className="notice-week card">
          <h2><span aria-hidden="true">▤</span>이번 주 공지 요약</h2>
          <small>{shortDay(summary.from)} – {shortDay(summary.to)}</small>
          <dl>
            <div><dt>신규 공지</dt><dd>{summary.fresh}건</dd></div>
            <div><dt>읽지 않음</dt><dd data-alert={summary.unread > 0}>{summary.unread}건</dd></div>
          </dl>
        </section>
        <section className="notice-upcoming card">
          <h2>다가오는 공지 일정</h2>
          {!events.length && <p>예정된 일정이 없습니다.</p>}
          {events.map(notice => <button key={notice.id} onClick={() => open(notice)}>
            <b>{shortDay(notice.eventDay!)}</b>
            <span>{notice.title}<small>{days[new Date(notice.eventDay + 'T12:00:00').getDay()]}요일{notice.eventTime && ' · ' + notice.eventTime}</small></span>
          </button>)}
        </section>
        <section className="notice-tip card">
          <h2>놓치지 말아야 할 소식</h2>
          <p>중요한 공지는 상단에 고정하고,<br/>관련 일정을 캘린더에 추가해 보세요.</p>
          <button onClick={openCalendar}>▦ 캘린더 바로가기 →</button>
        </section>
      </aside>
    </div>

    {deleteDialog}
  </div>
}
