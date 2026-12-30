// 오늘 TO-DO 화면의 계산. 화면 코드 없이 이 파일만 테스트할 수 있다.
import type { Task } from './dashboardStore.ts'
import { dayKey } from './schedule.ts'

export const priorities = ['높음', '보통', '낮음'] as const
export type Sort = 'priority' | 'time'

const addDays = (date: Date, offset: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
// 우선순위가 없는 예전 할 일은 '보통'으로 본다.
const rank = (task: Task) => priorities.indexOf(task.priority ?? '보통')
// 시각이 없으면 그날의 마지막으로 본다.
const due = (task: Task) => task.day + ' ' + (task.time || '99:99')

// 끝나지 않은 일을 먼저, 그 안에서 고른 기준으로 정렬한다.
export function sortTasks(tasks: Task[], by: Sort) {
  return [...tasks].sort((a, b) => Number(a.done) - Number(b.done)
    || (by === 'priority' ? rank(a) - rank(b) || due(a).localeCompare(due(b)) : due(a).localeCompare(due(b)) || rank(a) - rank(b)))
}

export function doneRate(tasks: Task[]) {
  return tasks.length ? Math.round(tasks.filter(task => task.done).length / tasks.length * 100) : undefined
}

export function status(task: Task, today: string) {
  if (task.done) return '완료'
  if (task.day < today) return '지남'
  return task.day === today && task.time ? '오늘 마감' : '대기'
}

// 이번 주(일~토)에 마감인데 아직 끝나지 않은 일
export function weekDue(tasks: Task[], today: Date) {
  const from = dayKey(addDays(today, -today.getDay()))
  const to = dayKey(addDays(today, 6 - today.getDay()))
  return tasks.filter(task => !task.done && task.day >= from && task.day <= to)
    .sort((a, b) => due(a).localeCompare(due(b)))
}

// 최근 7일의 날짜별 달성률. 할 일이 없는 날은 평균에서 뺀다. change는 그 전 7일과의 차이다.
export function achievement(tasks: Task[], today: Date) {
  const week = (end: number) => Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, end - 6 + i)
    return { day: dayKey(date), weekday: date.getDay(), rate: doneRate(tasks.filter(task => task.day === dayKey(date))) }
  })
  const average = (days: { rate?: number }[]) => {
    const rates = days.flatMap(day => day.rate ?? [])
    return rates.length ? Math.round(rates.reduce((sum, rate) => sum + rate, 0) / rates.length) : undefined
  }
  const days = week(0)
  const now = average(days), before = average(week(-7))
  return { days, average: now, change: now === undefined || before === undefined ? undefined : now - before }
}
