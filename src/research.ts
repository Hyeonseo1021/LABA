// 진행중인 연구 화면의 계산. 화면 코드 없이 이 파일만 테스트할 수 있다.
import type { Progress } from './dashboardStore.ts'

export const statuses = ['진행중', '검토중', '지연'] as const
export const types = ['국책', '산학', '개인'] as const
export type Status = (typeof statuses)[number]
export type Sort = 'due' | 'progress'

const DAY = 86400000
// today, start, due는 모두 YYYY-MM-DD
const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

// 시작일부터 마감일까지 얼마나 지났는지. 둘 중 하나가 없거나 순서가 틀리면 계산하지 않는다.
export function periodPercent(start: string | undefined, due: string, today: string) {
  if (!start || !due || due < start) return undefined
  if (today >= due) return 100
  return Math.max(0, Math.round(between(start, today) / between(start, due) * 100))
}

export function dday(due: string, today: string) {
  if (!due) return ''
  const left = between(today, due)
  return left === 0 ? 'D-DAY' : left > 0 ? 'D-' + left : 'D+' + -left
}

// 마감이 지났는데 끝나지 않은 '진행중' 연구는 지연으로 본다. '검토중'은 그대로 둔다.
export function statusOf(row: Progress | undefined, today: string): Status {
  const status = row?.status ?? '진행중'
  return status === '진행중' && row?.due && row.due < today && row.percent < 100 ? '지연' : status
}

export function sortStudies<T extends { row?: Progress }>(studies: T[], by: Sort) {
  return [...studies].sort((a, b) => by === 'due'
    ? (a.row?.due || '9999').localeCompare(b.row?.due || '9999')
    : (b.row?.percent ?? -1) - (a.row?.percent ?? -1))
}

export function researchSummary(studies: { row?: Progress }[], today: string) {
  const open = studies.filter(study => (study.row?.percent ?? 0) < 100)
  const dueThisMonth = open.flatMap(study => study.row?.due.startsWith(today.slice(0, 7)) ? [study.row.due] : []).sort()
  // 평균은 진척도를 한 번이라도 입력한 연구만 센다.
  const entered = open.flatMap(study => study.row ? [study.row.percent] : [])
  return {
    active: open.length,
    dueThisMonth,
    average: entered.length ? Math.round(entered.reduce((sum, value) => sum + value, 0) / entered.length) : undefined,
    delayed: studies.filter(study => statusOf(study.row, today) === '지연').length,
  }
}
