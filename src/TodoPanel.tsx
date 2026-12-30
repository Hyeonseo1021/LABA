import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from './AccountUI'
import { taskList } from './dashboardStore'
import type { Task } from './dashboardStore'
import { dayKey, days, monthCells, shiftMonth } from './schedule'
import { achievement, doneRate, priorities, sortTasks, status, weekDue } from './todo'
import type { Sort } from './todo'
import { useList } from './useList'

const filters = ['전체', '진행중', '완료'] as const
const readDay = (key: string) => new Date(key + 'T12:00:00')
const shortDay = (key: string) => readDay(key).getMonth() + 1 + '.' + readDay(key).getDate()

function readForm(form: HTMLFormElement) {
  const fields = new FormData(form)
  const field = (name: string) => String(fields.get(name) ?? '').trim()
  return { title: field('title'), day: field('day'), time: field('time'), priority: field('priority') as Task['priority'] }
}

function TaskFields({ task, day }: { task?: Task; day: string }) {
  return <>
    <input aria-label="마감 날짜" name="day" type="date" min="1900-01-01" max="9999-12-31" defaultValue={task?.day ?? day} required/>
    <input aria-label="마감 시각" name="time" type="time" defaultValue={task?.time}/>
    <select aria-label="우선순위" name="priority" defaultValue={task?.priority ?? '보통'}>
      {priorities.map(value => <option key={value} value={value}>우선순위 {value}</option>)}
    </select>
  </>
}

export default function TodoPanel({ labId, userId, today }: { labId: string; userId: string; today: string }) {
  const list = useMemo(() => taskList(labId, userId), [labId, userId])
  const tasks = useList(list)
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(() => readDay(today))
  const [filter, setFilter] = useState<(typeof filters)[number]>('전체')
  const [sort, setSort] = useState<Sort>('priority')
  const [editing, setEditing] = useState<Task>()

  if (tasks.failed) return <p className="home-status card" role="alert">저장된 목록을 읽을 수 없습니다.</p>
  if (!tasks.ready) return <p className="home-status card" role="status">불러오는 중…</p>

  const daily = tasks.items.filter(task => task.day === day)
  const done = daily.filter(task => task.done).length
  const rate = doneRate(daily) ?? 0
  const counts = { 전체: daily.length, 진행중: daily.length - done, 완료: done }
  const shown = sortTasks(daily.filter(task => filter === '전체' || task.done === (filter === '완료')), sort)
  const upcoming = weekDue(tasks.items, readDay(today))
  const report = achievement(tasks.items, readDay(today))
  const date = readDay(day)
  const dayName = day === today ? '오늘' : date.getMonth() + 1 + '월 ' + date.getDate() + '일'

  function selectDay(next: string) {
    setDay(next)
    setMonth(readDay(next))
  }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget // 저장을 기다린 뒤에는 event.currentTarget이 비어 있다.
    const entry = readForm(form)
    if (!entry.title || !entry.day) return tasks.report('날짜와 할 일을 입력해 주세요.')
    if (await tasks.put({ id: crypto.randomUUID(), done: false, ...entry })) {
      form.reset()
      if (entry.day !== day) tasks.report(shortDay(entry.day) + '에 추가했어요.')
    }
  }
  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const entry = readForm(event.currentTarget)
    if (!entry.title || !entry.day) return tasks.report('날짜와 할 일을 입력해 주세요.')
    if (await tasks.put({ ...editing!, ...entry })) setEditing(undefined)
  }

  return <div className="todo-layout">
    <section className="todo-main card" aria-label={dayName + ' 내 작업'}>
      <header>
        <h2><span aria-hidden="true">✓</span>{dayName} 내 작업 TODO</h2>
        <button className="full-view" aria-disabled="true" title="전체 작업 화면 준비 중">전체 보기 →</button>
      </header>
      <div className="todo-progress">
        <div>
          <strong>진행률 {done}/{daily.length} 완료 ({rate}%)</strong>
          <small>{!daily.length ? '등록된 작업이 없어요.' : daily.length === done ? '모든 작업을 끝냈어요.'
            : '전체 작업 기준 · ' + (daily.length - done) + '개 작업이 남았어요.'}</small>
        </div>
        <b>{rate}%</b>
        <span className="todo-bar"><span style={{ width: rate + '%' }}/></span>
      </div>
      <div className="todo-filters">
        {filters.map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
          {value} {counts[value]}
        </button>)}
        <select aria-label="정렬" value={sort} onChange={e => setSort(e.target.value as Sort)}>
          <option value="priority">우선순위 순</option>
          <option value="time">마감 시각 순</option>
        </select>
      </div>
      <ul className="todo-list">
        {shown.map(task => <li key={task.id} data-done={task.done}>
          <input type="checkbox" aria-label={task.title + ' 완료'} checked={task.done}
            onChange={() => void tasks.put({ ...task, done: !task.done })}/>
          <button className="todo-title" title="눌러서 변경" onClick={() => { tasks.report(''); setEditing(task) }}>
            <span>{task.title}</span>
            <small>우선순위 {task.priority ?? '보통'} / {task.day === today ? '오늘' : shortDay(task.day)}
              {task.time ? ' ' + task.time + '까지' : ''}</small>
          </button>
          <i data-priority={task.priority ?? '보통'} aria-hidden="true"/>
          <span className="todo-badge" data-status={status(task, today)}>{status(task, today)}</span>
        </li>)}
        {!shown.length && <li className="todo-empty">표시할 작업이 없습니다.</li>}
      </ul>
      <form className="todo-add" key={day} onSubmit={add}>
        <div>
          <input aria-label="새 작업" name="title" placeholder="+ 새 작업 추가" required maxLength={180}/>
          <button>Enter ↵</button>
        </div>
        <div className="todo-options"><TaskFields day={day}/></div>
      </form>
      <p className="todo-summary" role="status">
        {tasks.message || `완료한 작업 ${done}개 · 전체 작업의 ${rate}%를 달성했어요.`}
      </p>
    </section>

    <div className="todo-side">
      <section className="todo-calendar card" aria-label="날짜 선택">
        <header>
          <button aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <strong>{month.getFullYear()}년 {month.getMonth() + 1}월</strong>
          <button aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </header>
        <div className="mini-month">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((name, index) => <span key={index}>{name}</span>)}
          {monthCells(month).map((cell, index) => cell ? <button key={index} aria-label={dayKey(cell)}
            aria-pressed={dayKey(cell) === day} aria-current={dayKey(cell) === today ? 'date' : undefined}
            onClick={() => selectDay(dayKey(cell))}>{cell.getDate()}</button> : <span key={index}/>)}
        </div>
      </section>
      <section className="todo-due card" aria-label="이번 주 마감 작업">
        <h3><span aria-hidden="true">◷</span>이번 주 마감 작업</h3>
        {!upcoming.length && <p>이번 주에 남은 작업이 없어요.</p>}
        {upcoming.map(task => <button key={task.id} onClick={() => { selectDay(task.day); setFilter('전체') }}>
          <b data-tone={task.day <= today ? 'urgent' : undefined}>{task.day === today ? '오늘' : shortDay(task.day)}</b>
          <span>{task.title}</span>
          <small>{task.time}</small>
        </button>)}
      </section>
      <section className="todo-rate card" aria-label="작업 달성률">
        <h3><span aria-hidden="true">▥</span>작업 달성률<small>최근 7일</small></h3>
        <p><strong>평균 {report.average === undefined ? '–' : report.average + '%'}</strong>
          {report.change !== undefined && <small>전주 대비 {report.change > 0 ? '+' : ''}{report.change}%</small>}</p>
        <div className="rate-chart">
          {report.days.map(item => <div key={item.day} data-today={item.day === today}
            title={shortDay(item.day) + ' · ' + (item.rate === undefined ? '작업 없음' : item.rate + '%')}>
            <span><span style={{ height: (item.rate ?? 0) + '%' }}/></span>
            <small>{days[item.weekday]}</small>
          </div>)}
        </div>
      </section>
    </div>

    {editing && <Dialog title="작업 변경" close={() => setEditing(undefined)}>
      <form className="todo-editor" onSubmit={change}>
        <input aria-label="할 일" name="title" defaultValue={editing.title} required maxLength={180}/>
        <div className="todo-options"><TaskFields task={editing} day={day}/></div>
        {tasks.message && <p role="alert">{tasks.message}</p>}
        <footer>
          <button type="button" className="button danger" onClick={async () => {
            if (await tasks.remove(editing.id)) setEditing(undefined)
          }}>삭제</button>
          <button type="button" className="button" onClick={() => setEditing(undefined)}>취소</button>
          <button className="button dark">변경 완료</button>
        </footer>
      </form>
    </Dialog>}
  </div>
}
