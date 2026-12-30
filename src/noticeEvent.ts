// 공지와 캘린더 일정의 연결. 연결 정보(meetingIds)는 공지에 저장하고 일정 구조는 바꾸지 않는다.
import type { Notice } from './dashboardStore.ts'
import type { Meeting } from './data.ts'

export type EventInput = {
  title: string; day: string; time: string; endTime: string; place: string
  kind: Meeting['kind']; reminder?: number
}

// meetings에는 내가 볼 수 있는 일정만 들어 있으므로, 남의 '나의 일정'이나 지운 일정은 연결로 보지 않는다.
export const linkedEvents = (notice: Notice, meetings: Meeting[]) =>
  meetings.filter(meeting => notice.meetingIds?.includes(meeting.id))

export function noticeEvent(id: string, ownerId: string, heading: string, input: EventInput): Meeting {
  return {
    id, ownerId, kind: input.kind, title: input.title, day: input.day, time: input.time, endTime: input.endTime,
    place: input.place, online: /^https?:\/\//i.test(input.place), guests: [], reminder: input.reminder,
    memo: '원본 공지: ' + heading,
  }
}
