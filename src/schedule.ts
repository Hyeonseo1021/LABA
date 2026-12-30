import type { Meeting } from './data'

export const groups = ['개인', '세미나', '미팅'] as const
export const labels = { 개인: '나의 일정', 세미나: '랩 일정', 미팅: '회의' }
export const days = ['일', '월', '화', '수', '목', '금', '토']
export type Group = Meeting['kind']
export type Filter = Group | '전체'

export function dayKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export function onDay(event: Meeting, date: Date) {
  const key = dayKey(date)
  if (key === event.day) return true
  if (key < event.day || !event.repeat) return false
  if (event.repeat === 'monthly') return key.slice(-2) === event.day.slice(-2)
  return new Date(event.day + 'T12:00:00').getDay() === date.getDay()
}

export function eventsFor(events: Meeting[], date: Date, filter: Filter = '전체') {
  return events.filter(event => (filter === '전체' || event.kind === filter) && onDay(event, date))
    .sort((a, b) => a.time.localeCompare(b.time))
}

export function visibleEvents(events: Meeting[], userId: string) {
  return events.filter(event => event.kind !== '개인' || event.ownerId === userId)
}

export function shiftMonth(date: Date, offset: number) {
  const target = new Date(date.getFullYear(), date.getMonth() + offset, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(date.getDate(), lastDay))
  return target
}

export function monthCells(date: Date) {
  const year = date.getFullYear()
  const month = date.getMonth()
  const first = new Date(year, month, 1).getDay()
  const count = new Date(year, month + 1, 0).getDate()
  return Array.from({ length: Math.ceil((first + count) / 7) * 7 }, (_, i) => {
    const day = i - first + 1
    return day >= 1 && day <= count ? new Date(year, month, day) : null
  })
}

// from부터 days일 동안의 일정 수. 반복 일정은 나오는 날마다 센다.
function countDays(events: Meeting[], from: Date, days: number, kind?: Group) {
  let count = 0
  for (let i = 0; i < days; i++) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i)
    count += eventsFor(events, day, kind ?? '전체').length
  }
  return count
}

// 캘린더 위 숫자 카드. change는 전월(주간 회의는 4주 전)과의 차이다.
export function monthStats(events: Meeting[], today: Date) {
  const y = today.getFullYear(), m = today.getMonth()
  const week = today.getDate() - today.getDay() // 이번 주 일요일
  const inMonth = (offset: number, kind?: Group) =>
    countDays(events, new Date(y, m + offset, 1), new Date(y, m + offset + 1, 0).getDate(), kind)
  const meetingsFrom = (date: number) => countDays(events, new Date(y, m, date), 7, '미팅')
  const card = (value: number, before: number) => ({ value, change: value - before })
  return {
    month: card(inMonth(0), inMonth(-1)),
    meetings: card(meetingsFrom(week), meetingsFrom(week - 28)),
    seminars: card(inMonth(0, '세미나'), inMonth(-1, '세미나')),
  }
}

// 끝나지 않았고 마감일이 today부터 7일 안인 연구 수
export function dueSoon(rows: { percent: number; due: string }[], today: Date) {
  const from = dayKey(today)
  const to = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7))
  return rows.filter(row => row.percent < 100 && row.due >= from && row.due <= to).length
}

export function reminderList(events: Meeting[], userId: string, now: Date) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return [now, tomorrow].flatMap(day => eventsFor(events, day).flatMap(event => {
    if (!event.reminder || event.ownerId !== userId) return []
    const remaining = new Date(dayKey(day) + 'T' + event.time).getTime() - now.getTime()
    return remaining > 0 && remaining <= event.reminder * 60000
      ? [`${day === now ? '오늘' : '내일'} ${event.time} · ${event.title}`] : []
  }))
}
