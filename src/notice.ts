// 공지 목록의 검색·정렬·요약 계산. 화면 코드 없이 이 파일만 테스트할 수 있다.
import type { Notice } from './dashboardStore.ts'
import { dayKey } from './schedule.ts'

export const chips = ['전체', '긴급', '일반', '행정', '연구'] as const
export const sorts = { new: '최신순', old: '오래된 순', views: '조회 많은 순' } as const
export type Chip = (typeof chips)[number]
export type NoticeSort = keyof typeof sorts
export const pageSize = 5

// 말머리를 붙인 제목. 카테고리가 없는 예전 공지는 그대로 둔다.
export const heading = (notice: Pick<Notice, 'title' | 'category'>) =>
  (notice.category ? '[' + notice.category + '] ' : '') + notice.title

// 임시저장한 공지는 쓴 사람에게만 보인다.
export const visibleNotices = (notices: Notice[], userId: string) =>
  notices.filter(notice => !notice.draft || notice.authorId === userId)

export function filterNotices(notices: Notice[], chip: Chip, query: string) {
  const word = query.trim().toLowerCase()
  return notices.filter(notice =>
    (chip === '전체' || (chip === '긴급' ? !!notice.urgent : chip === '일반' ? !notice.urgent : notice.category === chip))
    && (!word || [heading(notice), notice.body, notice.author].some(text => text.toLowerCase().includes(word))))
}

// 작성 시각이 없는 예전 공지는 가장 오래된 것으로 보고, 저장된 순서를 지킨다.
export function sortNotices(notices: Notice[], by: NoticeSort) {
  const time = (notice: Notice) => notice.createdAt ?? ''
  return [...notices].sort((a, b) => by === 'views' ? b.read.length - a.read.length || time(b).localeCompare(time(a))
    : by === 'new' ? time(b).localeCompare(time(a)) : time(a).localeCompare(time(b)))
}

// 1 … 4 5 6 … 9 처럼 보여줄 페이지 번호
export function pageNumbers(current: number, total: number) {
  const wanted = [...new Set([1, current - 1, current, current + 1, total])]
    .filter(page => page >= 1 && page <= total).sort((a, b) => a - b)
  return wanted.flatMap((page, i) => i && page - wanted[i - 1] > 1 ? ['…' as const, page] : [page])
}

// 이번 주(월~일) 새 공지 수와 내가 안 읽은 공지 수
export function weekSummary(notices: Notice[], userId: string, today: Date) {
  const monday = today.getDate() - (today.getDay() + 6) % 7
  const from = new Date(today.getFullYear(), today.getMonth(), monday)
  const to = new Date(today.getFullYear(), today.getMonth(), monday + 6)
  const published = notices.filter(notice => !notice.draft)
  return {
    from: dayKey(from),
    to: dayKey(to),
    fresh: published.filter(notice => {
      const day = notice.createdAt && dayKey(new Date(notice.createdAt))
      return !!day && day >= dayKey(from) && day <= dayKey(to)
    }).length,
    unread: published.filter(notice => !notice.read.includes(userId)).length,
  }
}

export function upcoming(notices: Notice[], today: string) {
  return notices.filter(notice => !notice.draft && notice.eventDay && notice.eventDay >= today)
    .sort((a, b) => (a.eventDay + ' ' + (a.eventTime ?? '')).localeCompare(b.eventDay + ' ' + (b.eventTime ?? '')))
    .slice(0, 4)
}
