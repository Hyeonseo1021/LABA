import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Dialog } from './AccountUI'
import type { Lab, Member } from './accounts'
import { readList } from './data'
import type { Project } from './data'
import dot from './assets/home/dot.svg'

type Section = '공지사항' | '진행중인 연구' | 'To-Do' | '멤버'
type Notice = { id: string; title: string; body: string; author: string; read: string[] }
type Task = { id: string; day: string; title: string; done: boolean }
type Progress = { id: string; percent: number; due: string }

function useList<T>(key: string, report: (text: string) => void) {
  const [values, update] = useState(() => {
    try { return readList<T>(key) } catch { return null }
  })
  function save(next: T[]) {
    if (!values) return false
    try {
      localStorage.setItem(key, JSON.stringify(next))
      update(next)
      report('')
      return true
    } catch { report('이 PC의 저장 공간을 확인해 주세요.'); return false }
  }
  return [values ?? [], save, !values] as const
}

function Meter({ value }: { value: number }) {
  return <span className="summary-meter"><span style={{ width: value + '%' }}/></span>
}

type Props = {
  lab: Lab
  member: Member
  projects: Project[]
  today: string
  invite: () => void
  openArchive: () => void
}

export default function HomeCards({ lab, member, projects, today, invite, openArchive }: Props) {
  const [panel, show] = useState<Section>()
  const [error, report] = useState('')
  const [notices, saveNotices, noticesFailed] = useList<Notice>('laba.notices.v1.' + lab.id, report)
  const [tasks, saveTasks, tasksFailed] = useList<Task>('laba.tasks.v1.' + lab.id + '.' + member.userId, report)
  const [progress, saveProgress, progressFailed] = useList<Progress>('laba.progress.v1.' + lab.id, report)
  const [taskDay, setTaskDay] = useState(today)
  const [writing, write] = useState(false)
  const manager = member.role !== '구성원'
  const unread = notices.filter(item => !item.read.includes(member.userId))
  useEffect(() => {
    if (!projects.length || !progress.length) return
    const ids = new Map(projects.flatMap(p => p.research.map((name, i) =>
      [JSON.stringify([p.year, p.project, name]), p.studyIds?.[i]] as const)))
    if (!progress.some(row => ids.get(row.id))) return
    saveProgress(progress.filter(row => !progress.some(other => other.id === ids.get(row.id)))
      .map(row => ({ ...row, id: ids.get(row.id) || row.id })))
  }, [projects, progress])
  const studies = projects.flatMap(project => project.research.map((name, index) => {
    const id = project.studyIds?.[index] || JSON.stringify([project.year, project.project, name])
    const saved = progress.find(item => item.id === id || item.id === JSON.stringify([project.year, project.project, name]))
    return { id, name, label: project.year + '년 · ' + project.project, percent: saved?.percent ?? 0, due: saved?.due ?? '' }
  }))
  const active = studies.filter(study => study.percent < 100)
  const average = active.length ? Math.round(active.reduce((a, b) => a + b.percent, 0) / active.length) : 0
  const near = active.filter(study => study.due && study.due >= today &&
    Date.parse(study.due) - Date.parse(today) <= 7 * 86400000).length
  const daily = tasks.filter(task => task.day === today)
  const count = daily.filter(task => task.done).length
  const next = daily.find(task => !task.done)
  const members = [member, ...lab.members.filter(person => person.userId !== member.userId)]
  const online = members.filter(person => person.userId === member.userId)
  function summary(title: Section, body: ReactNode, failed = false) {
    return <button className="home-summary card" aria-label={title + ' 열기'} onClick={() => {
      report(''); write(false); show(title); setTaskDay(today)
    }}>
      <span className="summary-title">{title}<span aria-hidden="true">→</span></span>
      {failed ? <span>목록을 불러올 수 없습니다.</span> : body}
    </button>
  }
  const failed = panel === '공지사항' ? noticesFailed : panel === '진행중인 연구' ? progressFailed : panel === 'To-Do' && tasksFailed

  return <div className="summary-grid">
    {summary('공지사항', <>
      <span className="summary-number"><b>{notices.length}</b>건<span className="unread">안 읽음 {unread.length}</span></span>
      <span className="notice-preview">{notices[0]?.title ?? '새 공지가 없습니다.'}</span>
    </>, noticesFailed)}
    {summary('진행중인 연구', <>
      <span className="summary-number"><b>{active.length}</b>건<span title="7일 이내 마감 예정">마감 임박 {near}</span></span>
      <span className="summary-footer"><span>평균 진행률 <b>{average}%</b></span><Meter value={average}/></span>
    </>, progressFailed)}
    {summary('To-Do', <>
      <span className="summary-number"><b>{count}</b>/ {daily.length} 완료</span>
      <span className="summary-footer">
        <span><img src={dot} alt=""/><span>{next ? '다음 할 일 · ' + next.title : daily.length ? '오늘 할 일 완료' : '할 일이 없습니다.'}</span></span>
        <Meter value={daily.length ? count / daily.length * 100 : 0}/>
      </span>
    </>, tasksFailed)}
    {summary('멤버', <>
      <span className="summary-number" title="이 PC에서 접속한 계정 기준"><b>{online.length}</b>/ {members.length}명 온라인</span>
      <span className="member-stack">{members.slice(0,5).map(person =>
        <span key={person.userId} title={person.name}>{person.name.slice(0,1)}</span>)}
        {members.length > 5 && <span className="more-members">+{members.length - 5}</span>}
      </span>
    </>)}
    {panel && <Dialog title={panel} close={() => show(undefined)}>
      {failed ? <p role="alert">저장된 목록을 읽을 수 없습니다.</p> :
      panel === '멤버' ? <>
        <p>현재 접속 정보는 이 PC의 로그인 상태를 기준으로 표시됩니다.</p>
        {members.map(person => <div key={person.userId} className="summary-line">
          <span className="avatar">{person.name.slice(0,1)}</span><strong>{person.name}</strong>
          <small>{person.position || person.role}{person.userId === member.userId ? ' · 나' : ''}</small>
        </div>)}
        {manager && <button className="button dark" onClick={invite}>구성원 초대</button>}
      </> : panel === '공지사항' ? <>
        {manager && !writing && <button className="button dark" onClick={() => write(true)}>공지 작성</button>}
        {writing && <form className="workspace-form" onSubmit={e => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const title = String(fields.get('title')).trim()
          const body = String(fields.get('body')).trim()
          if (!title || !body) return report('제목과 내용을 입력해 주세요.')
          if (saveNotices([{ id: crypto.randomUUID(), title, body, author: member.name, read: [member.userId] }, ...notices])) write(false)
        }}>
          <label className="field">제목<input name="title" maxLength={100} required/></label>
          <label className="field">내용<textarea name="body" required maxLength={3000}/></label>
          <div className="switch-actions"><button className="button" type="button" onClick={() => write(false)}>취소</button>
            <button className="button dark">연구실에 등록</button></div>
        </form>}
        {!notices.length && !writing && <p>등록된 공지가 없습니다.</p>}
        {notices.map(notice => <details key={notice.id} className="home-notice" onToggle={e => {
          if (e.currentTarget.open && !notice.read.includes(member.userId)) saveNotices(notices.map(n =>
            n.id === notice.id ? { ...n, read: [...n.read, member.userId] } : n))
        }}>
          <summary>{notice.title}{!notice.read.includes(member.userId) && ' · 안 읽음'}</summary>
          <small>{notice.author}</small><p>{notice.body}</p>
        </details>)}
      </> : panel === 'To-Do' ? <>
        <label className="field">날짜<input type="date" value={taskDay} onChange={e => setTaskDay(e.target.value)}/></label>
        <form className="summary-line" onSubmit={e => {
          e.preventDefault()
          const title = String(new FormData(e.currentTarget).get('title')).trim()
          if (!title || !taskDay) return report('날짜와 할 일을 입력해 주세요.')
          if (saveTasks([...tasks, { id: crypto.randomUUID(), title, day: taskDay, done: false }])) e.currentTarget.reset()
        }}>
          <input aria-label="할 일" name="title" placeholder="할 일을 입력하세요" required maxLength={180}/>
          <button className="button dark">추가</button>
        </form>
        {!tasks.some(item => item.day === taskDay) && <p>등록된 할 일이 없습니다.</p>}
        {tasks.filter(task => task.day === taskDay).map(task => <div className="summary-line" key={task.id}>
          <label><input type="checkbox" checked={task.done} onChange={() => saveTasks(tasks.map(t =>
            t.id === task.id ? { ...t, done: !t.done } : t))}/>{task.title}</label>
          <button className="panel-link" onClick={() => saveTasks(tasks.filter(t => t.id !== task.id))}>삭제</button>
        </div>)}
      </> : <>
        {!studies.length && <p>등록된 연구가 없습니다. 연구 아카이브의 ‘사업 추가’에서 연구를 등록할 수 있습니다.</p>}
        {studies.map(study => <form key={study.id} className="workspace-form" onSubmit={e => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const updated = { id: study.id, due: String(fields.get('due')), percent: Number(fields.get('percent')) }
          if (saveProgress([...progress.filter(item => item.id !== study.id), updated])) report('진행률을 저장했습니다.')
        }}>
          <strong>{study.label} / {study.name}</strong>
          <div className="summary-line">
            <label className="field">진행률 (%)<input type="number" name="percent" min={0} max={100} required defaultValue={study.percent} readOnly={!manager}/></label>
            <label className="field">마감일<input name="due" type="date" defaultValue={study.due} readOnly={!manager}/></label>
            {manager && <button className="button">저장</button>}
          </div>
        </form>)}
        <button className="button dark" onClick={openArchive}>연구 아카이브 열기</button>
      </>}
      {error && <p role="status">{error}</p>}
    </Dialog>}
  </div>
}
