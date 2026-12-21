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

export function reminderList(events: Meeting[], userId: string, now: Date) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return [now, tomorrow].flatMap(day => eventsFor(events, day).flatMap(event => {
    if (!event.reminder || event.ownerId !== userId) return []
    const remaining = new Date(dayKey(day) + 'T' + event.time).getTime() - now.getTime()
    return remaining > 0 && remaining <= event.reminder * 60000
      ? [`${day === now ? '오늘' : '내일'} ${event.time} · ${event.title}`] : []
  }))
}
