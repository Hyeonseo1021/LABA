import { dayKey } from './schedule.ts'

type Proposal = { readonly day: string; readonly time: string } | { readonly error: string }

const dateOrTime = /\d|오전|오후|오늘|내일|모레|요일|(?:이번|다음)\s*(?:주|달)|내년|올해|정오|자정|아침|저녁|새벽|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시/
const formatError = { error: '날짜와 시간을 한 번에 입력해 주세요. 예를 들어 “다음 회의 3월 5일 오후 2시 30분”처럼 적어 주세요.' }

export function parseMeetingProposal(text: string, meetingDay: string): Proposal | undefined {
  const match = text.match(/(?<![\d.+/-])(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2})(?::(\d{2})|시(?:\s*(\d{1,2})분?)?)(?!\s*[:반분])/)
  if (!match) return dateOrTime.test(text) ? formatError : undefined
  if (dateOrTime.test(text.replace(match[0], ''))) return formatError

  const [, explicitYear, month, day, period, hours, clockMinutes, spokenMinutes] = match
  const year = explicitYear ? +explicitYear : Number(meetingDay.slice(0, 4)) + Number(+month < Number(meetingDay.slice(5, 7)))
  const date = new Date(year, +month - 1, +day, 12)
  if (year < 1900 || year > 9999 || date.getMonth() + 1 !== +month || date.getDate() !== +day) {
    return { error: '해당 날짜가 달력에 없어요. 연도와 월, 일을 확인해 주세요.' }
  }
  const minutes = clockMinutes ?? spokenMinutes ?? '00'
  if (+minutes > 59 || (period ? +hours < 1 || +hours > 12 : +hours > 23)) {
    return { error: '시간을 확인해 주세요. 오전·오후는 1~12시, 24시간 표기는 0~23시, 분은 0~59까지 입력할 수 있어요.' }
  }
  const hour = period ? +hours % 12 + (period === '오후' ? 12 : 0) : +hours
  return { day: dayKey(date), time: String(hour).padStart(2, '0') + ':' + minutes.padStart(2, '0') }
}
