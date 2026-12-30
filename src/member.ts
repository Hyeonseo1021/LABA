// 멤버 화면의 계산. 화면 코드 없이 이 파일만 테스트할 수 있다.
import type { Meeting } from './data'
import type { Notice, Task } from './dashboardStore.ts'
import { dayKey, onDay } from './schedule.ts'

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

// 이번 달 1일부터 오늘까지의 활동. 회의는 참석자이거나 만든 사람인 것을 센다(반복 회의는 날마다).
export function activity(meetings: Meeting[], notices: Notice[], tasks: Task[] | undefined, userId: string, today: Date) {
  const month = dayKey(today).slice(0, 7)
  const joined = meetings.filter(item => item.kind === '미팅' && (item.ownerId === userId || item.guests?.includes(userId)))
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
