import { useMemo } from 'react'
import type { Meeting, Project } from './data'
import { progressList } from './dashboardStore'
import { dueSoon, monthStats, shiftMonth } from './schedule'
import { useList } from './useList'

type Props = { labId: string; meetings: Meeting[]; projects: Project[]; now: Date }

export const statIcons = {
  columns: <path d="M4 4h16v16H4zM8.5 7v10M12 7v10M15.5 7v10"/>,
  calendar: <path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>,
  clock: <><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12h4"/></>,
  list: <path d="M4 4h16v16H4zM7.5 8.5h9M7.5 12h9M7.5 15.5h9"/>,
  alert: <path d="M12 5v9M12 19h.01" strokeWidth="3" strokeLinecap="round"/>,
}

export default function MonthStats({ labId, meetings, projects, now }: Props) {
  const list = useMemo(() => progressList(labId), [labId])
  const progress = useList(list)
  const stats = monthStats(meetings, now)
  // 지금 있는 연구의 진행률만 센다. 연구 이름으로 저장한 예전 기록도 찾는다.
  const rows = projects.flatMap(project => project.research.flatMap((name, index) => {
    const oldId = JSON.stringify([project.year, project.project, name])
    const id = project.studyIds?.[index] || oldId
    return progress.items.find(row => row.id === id) ?? progress.items.find(row => row.id === oldId) ?? []
  }))
  const due = dueSoon(rows, now)
  const cards = [
    { title: '이번 달 일정', icon: 'calendar', ...stats.month },
    { title: '이번 주 회의', icon: 'clock', ...stats.meetings },
    { title: '세미나', icon: 'list', ...stats.seminars },
    { title: '마감 임박', icon: 'alert', ...(progress.ready
      ? { value: due, change: due - dueSoon(rows, shiftMonth(now, -1)) }
      : { value: undefined, change: undefined }) },
  ] as const

  return <div className="stat-grid">
    {cards.map(({ title, icon, value, change }) => <div className="stat-card card" key={title}>
      <span className="stat-icon" data-icon={icon} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">{statIcons[icon]}</svg>
      </span>
      <div>
        <span>{title}</span>
        <p>
          <strong>{value ?? '–'}</strong><small>건</small>
          <span className="stat-change" data-trend={change && change < 0 ? 'down' : undefined}>
            {change === undefined ? (progress.failed ? '불러올 수 없음' : '불러오는 중')
              : change ? (change > 0 ? '↑ ' : '↓ ') + Math.abs(change) + '건 전월 대비' : '전월과 같음'}
          </span>
        </p>
      </div>
    </div>)}
  </div>
}
