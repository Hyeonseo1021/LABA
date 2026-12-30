import { useState } from 'react'
import type { ActionItem } from './meetingRecords'
import { meetingTasks } from './meetingRecords'
import { MeetingDialog } from './MeetingUI'
import type { SessionProps } from './MeetingUI'
import { taskDirectory } from './taskFilters'
import type { TaskDirectory } from './taskFilters'
import Icon from './Icons'
import './meetingTasks.css'

type Editor = { readonly index: number; readonly remove: boolean }
type TaskFormProps = {
  readonly options: TaskDirectory['options']
  readonly row?: TaskDirectory['rows'][number]
  readonly initialOwner: string
  readonly close: () => void
  readonly commit: (task: ActionItem) => void
}

function TaskForm({ options, row, initialOwner, close, commit }: TaskFormProps) {
  const task = row?.task
  const [title, setTitle] = useState(task?.title ?? '')
  const retained = row && row.id !== 'unassigned' && !options.some(person => person.id === row.id)
  return <MeetingDialog title={row ? '후속 업무 수정' : '후속 업무 추가'} close={close} cancel="취소"
    actions={<button className="mb primary" disabled={!title.trim()}>변경 저장</button>}
    submit={form => {
      const id = form.get('assignee')
      const person = options.find(option => option.id === id)
      const previous = retained && row.id === id ? task : undefined
      commit({
        title: title.trim(), due: String(form.get('due') ?? ''), done: task?.done ?? false,
        assignee: person?.name ?? previous?.assignee ?? '', assigneeId: person?.id ?? previous?.assigneeId,
      })
    }}>
    <label>업무 내용<input required name="title" value={title} maxLength={240} placeholder="후속 업무를 입력하세요"
      onChange={e => setTitle(e.target.value)}/></label>
    <label>담당자<select name="assignee" defaultValue={row?.id ?? initialOwner}>
      <option value="unassigned">미정</option>
      {options.map(person => <option key={person.id} value={person.id}>{person.label}</option>)}
      {retained && <option value={row.id}>{row.label}</option>}
    </select></label>
    <label>기한<input type="date" name="due" defaultValue={task?.due} min="1900-01-01" max="9999-12-31"/></label>
  </MeetingDialog>
}

export function MeetingTasks({ record, lab, update }: SessionProps) {
  const tasks = meetingTasks(record)
  const { rows, options, filters, ownerOf } = taskDirectory(lab.members, tasks)
  const [selected, select] = useState('all')
  const [status, filter] = useState('all')
  const [editor, edit] = useState<Editor>()
  const owner = filters.some(option => option.id === selected) ? selected : 'all'
  const byOwner = rows.filter(row => owner === 'all' || row.id === owner)
  const completed = byOwner.filter(row => row.task.done).length
  const visible = byOwner.filter(row => status === 'all' || (status === 'done') === row.task.done)
  const current = editor && rows[editor.index]
  const close = () => edit(undefined)
  function save(next: readonly ActionItem[]) {
    if (!update({ tasks: next, task: undefined })) return false
    close()
    return true
  }
  function commit(task: ActionItem) {
    if (!editor) return
    const next = [...tasks]
    next[editor.index] = task
    if (!save(next)) return
    if (owner !== 'all' && ownerOf(task) !== owner) select('all')
    if (status !== 'all' && (status === 'done') !== task.done) filter('all')
  }
  function remove(index: number) {
    if (save(tasks.filter((_, i) => i !== index)) && byOwner.length === 1) select('all')
  }
  return <section className="meeting-tasks" aria-label="후속 업무 목록">
    <header>
      <b>후속 업무 <span aria-live="polite">{completed} / {byOwner.length} 완료</span></b>
      <button className="mb plain" type="button" onClick={() => edit({ index: tasks.length, remove: false })}>
        <Icon name="plus" size={14}/>후속 업무 추가
      </button>
    </header>
    {tasks.length > 0 && <div className="meeting-task-filters">
      <select aria-label="담당자별 업무" value={owner} onChange={e => select(e.target.value)}>
        <option value="all">전체 담당자 ({tasks.length})</option>
        {filters.map(option => <option value={option.id} key={option.id}>{option.label} ({option.count})</option>)}
      </select>
      <select aria-label="업무 상태" value={status} onChange={e => filter(e.target.value)}>
        <option value="all">전체 상태</option>
        <option value="open">미완료 ({byOwner.length - completed})</option>
        <option value="done">완료 ({completed})</option>
      </select>
    </div>}
    {!visible.length && <p role="status">{tasks.length ? '조건에 맞는 업무가 없어요.' : '등록된 후속 업무가 없어요.'}</p>}
    {visible.map(({ task, index, label }) => <article key={index} aria-label={task.title} className="meeting-task-row">
      <div className="meeting-task-title">
        <strong>{task.title}</strong>
        <span>{task.done ? '완료' : '미완료'}</span>
      </div>
      <div className="meeting-task-meta"><span>담당자 {label}</span><span>기한 {task.due || '미정'}</span></div>
      <div className="meeting-task-actions">
        <button className="mb" type="button" aria-pressed={task.done}
          onClick={() => save(tasks.map((value, i) => i === index ? { ...value, done: !value.done } : value))}>
          {task.done ? '완료 취소' : '완료로 표시'}
        </button>
        <button className="mb plain" type="button" onClick={() => edit({ index, remove: false })}>담당 · 기한 수정</button>
        <button className="mb plain" type="button" onClick={() => edit({ index, remove: true })}>삭제</button>
      </div>
    </article>)}
    {editor && (editor.remove && current
      ? <MeetingDialog title="이 업무를 삭제할까요?" close={close} cancel="취소"
          actions={<button className="mb primary" type="button"
            onClick={() => remove(current.index)}>업무 삭제</button>}>
          <b>{current.task.title}</b>
          <p>담당자 {current.label} · 기한 {current.task.due || '미정'}</p>
        </MeetingDialog>
      : <TaskForm options={options} row={current} close={close} commit={commit}
          initialOwner={options.some(person => person.id === owner) ? owner : 'unassigned'}/>)}
  </section>
}
