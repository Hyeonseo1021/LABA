// 멤버 화면의 계산. 화면 코드 없이 이 파일만 테스트할 수 있다.
import type { Meeting } from './data'
import type { Notice, Task } from './dashboardStore.ts'
import { holidays } from './holidays.ts'
import { dayKey, eventsFor, onDay } from './schedule.ts'

export const ranks = ['교수', '박사', '석사', '학부연구생'] as const
export type Rank = (typeof ranks)[number]

// 직위는 설정에서 자유롭게 입력한다. '석박사통합과정'은 '박사'로 묶인다.
export function rankOf(position: string): Rank | undefined {
  if (position.includes('학부')) return '학부연구생'
  return ranks.find(rank => position.includes(rank))
}

// 본인과 대표자가 아닌 사람에게 보여주는 가린 값
export const maskBirth = (birth: string) => birth.slice(0, 4) + '.**.**'

export function maskAddress(address: string) {
  const words = address.trim().split(/\s+/)
  const shown = words.slice(0, Math.min(2, words.length - 1))
  return [...shown, '****'].join(' ')
}

// '국민 123-456-5678' → '국민 123-****-5678'. 숫자가 8개보다 적으면 모두 가린다.
export function maskAccount(account: string) {
  const start = account.search(/\d/)
  const bank = start < 0 ? '' : account.slice(0, start).trim()
  const digits = account.replace(/\D/g, '')
  const number = digits.length < 8 ? '****' : digits.slice(0, 3) + '-****-' + digits.slice(-4)
  return bank ? bank + ' ' + number : number
}

const involves = (item: Meeting, userId: string) => item.ownerId === userId || !!item.guests?.includes(userId)

// 공개 일정: 랩 일정과 회의 중 그 멤버가 만들었거나 참석자인 것. '나의 일정'은 보여주지 않는다.
export const publicEvents = (meetings: Meeting[], userId: string) =>
  meetings.filter(item => item.kind !== '개인' && involves(item, userId))

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const clock = (hour: number) => String(hour).padStart(2, '0') + ':00'

// 이번 주 평일 9~18시에서 하루에 하나씩, 그날 가장 빠른 빈 1시간을 고른다. 공휴일은 건너뛴다.
// 랩 일정은 연구실 전체 일정으로 보고, 회의는 people 중 한 명이라도 관련되면 겹친 것으로 본다.
export function freeSlots(meetings: Meeting[], people: string[], now: Date, count = 3) {
  const busy = meetings.filter(item => item.kind === '세미나' || item.kind === '미팅' && people.some(id => involves(item, id)))
  const slots: { day: string; time: string; endTime: string }[] = []
  for (let weekday = 1; weekday <= 5 && slots.length < count; weekday++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + weekday, 12)
    if (holidays[dayKey(date)]) continue
    const taken = eventsFor(busy, date).filter(item => item.time).map(item => {
      const start = minutes(item.time)
      const end = item.endTime ? minutes(item.endTime) : 0
      return [start, end > start ? end : start + 60] // 종료 시간이 없으면 1시간으로 본다.
    })
    for (let hour = 9; hour < 18; hour++) {
      const past = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour) <= now
      if (past || taken.some(([start, end]) => start < (hour + 1) * 60 && end > hour * 60)) continue
      slots.push({ day: dayKey(date), time: clock(hour), endTime: clock(hour + 1) })
      break
    }
  }
  return slots
}

// 이번 달 1일부터 오늘까지의 활동. 회의는 참석자이거나 만든 사람인 것을 센다(반복 회의는 날마다).
export function activity(meetings: Meeting[], notices: Notice[], tasks: Task[] | undefined, userId: string, today: Date) {
  const month = dayKey(today).slice(0, 7)
  const joined = meetings.filter(item => item.kind === '미팅' && involves(item, userId))
  let attended = 0
  for (let date = 1; date <= today.getDate(); date++) {
    const day = new Date(today.getFullYear(), today.getMonth(), date, 12)
    attended += joined.filter(item => onDay(item, day)).length
  }
  return {
    meetings: attended,
    // 할 일은 개인 데이터라 본인 것을 넘겨받았을 때만 센다.
    tasks: tasks?.filter(task => task.done && task.day.startsWith(month)).length,
    notices: notices.filter(notice => !notice.draft && notice.authorId === userId
      && notice.createdAt && dayKey(new Date(notice.createdAt)).startsWith(month)).length,
  }
}
