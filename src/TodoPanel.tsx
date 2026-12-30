import { useMemo, useState } from 'react'
import { taskList } from './dashboardStore'
import { useList } from './useList'

export default function TodoPanel({ labId, userId, today }: { labId: string; userId: string; today: string }) {
  const list = useMemo(() => taskList(labId, userId), [labId, userId])
  const tasks = useList(list)
  const [day, setDay] = useState(today)
  const daily = tasks.items.filter(task => task.day === day)

  if (tasks.failed) return <p role="alert">저장된 목록을 읽을 수 없습니다.</p>
  if (!tasks.ready) return <p role="status">불러오는 중…</p>
  return <>
    <label className="field">날짜<input type="date" value={day} onChange={e => setDay(e.target.value)}/></label>
    <form className="summary-line" onSubmit={async e => {
      e.preventDefault()
      const form = e.currentTarget // 저장을 기다린 뒤에는 e.currentTarget이 비어 있다.
      const title = String(new FormData(form).get('title')).trim()
      if (!title || !day) return tasks.report('날짜와 할 일을 입력해 주세요.')
      if (await tasks.put({ id: crypto.randomUUID(), title, day, done: false })) form.reset()
    }}>
      <input aria-label="할 일" name="title" placeholder="할 일을 입력하세요" required maxLength={180}/>
      <button className="button dark">추가</button>
    </form>
    {!daily.length && <p>등록된 할 일이 없습니다.</p>}
    {daily.map(task => <div className="summary-line" key={task.id}>
      <label><input type="checkbox" checked={task.done}
        onChange={() => void tasks.put({ ...task, done: !task.done })}/>{task.title}</label>
      <button className="panel-link" onClick={() => void tasks.remove(task.id)}>삭제</button>
    </div>)}
    {tasks.message && <p role="status">{tasks.message}</p>}
  </>
}
