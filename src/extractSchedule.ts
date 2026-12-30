// 공지 본문에서 일정을 찾는 규칙 기반 추출기.
// 다른 파일을 불러오지 않고, 현재 시각도 읽지 않는다. 같은 (본문, 기준 날짜)면 항상 같은 결과가 나온다.
// 논문 실험(규칙 기반 vs LLM)에 쓰므로 규칙을 바꾸면 RULES_VERSION도 올린다.
export const RULES_VERSION = '1.0.0'

export type ExtractedSchedule = {
  title: string // 못 찾은 항목은 모두 빈 문자열
  day: string // YYYY-MM-DD
  startTime: string // HH:MM
  endTime: string
  place: string
}

// LLM 방식도 이 모양으로 만들면 그대로 바꿔 끼울 수 있다. baseDate는 YYYY-MM-DD.
export type ScheduleExtractor = (body: string, baseDate: string) => Promise<ExtractedSchedule[]>

// ── 규칙 ───────────────────────────────────────────────
// 연도 없는 날짜: 기준 연도로 보고, 기준 날짜보다 90일 넘게 과거면 다음 해로 본다.
// "28일(수)": 기준 날짜 이후에서 그 요일과 맞는 첫 28일. 맞는 달이 없으면 가장 가까운 28일.
// "다음 주 수요일": 한 주는 월요일에 시작한다.
// "2시"처럼 오전·오후가 없는 1~7시는 오후로 본다. "02:00"처럼 콜론으로 쓴 시각은 그대로 둔다.
const DAY = 86400000
const WEEKDAYS = '일월화수목금토'

const iso = (time: number) => new Date(time).toISOString().slice(0, 10)
// 2월 30일처럼 없는 날짜는 null
function utc(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.getTime() : null
}
function withoutYear(base: number, month: number, day: number) {
  const year = new Date(base).getUTCFullYear()
  const time = utc(year, month, day)
  return time !== null && base - time > 90 * DAY ? utc(year + 1, month, day) : time
}
function dayWithWeekday(base: number, day: number, weekday: number) {
  const date = new Date(base)
  const coming = Array.from({ length: 13 }, (_, i) => {
    const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + i, 1))
    return utc(first.getUTCFullYear(), first.getUTCMonth() + 1, day)
  }).filter((time): time is number => time !== null && time >= base)
  return coming.find(time => new Date(time).getUTCDay() === weekday) ?? coming[0] ?? null
}

const DATE = new RegExp([
  String.raw`(?<!\d)(\d{4})\s*(?:[.\-/]|년)\s*(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})(?!\d)\s*일?`, // 1,2,3
  String.raw`(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*일`, // 4,5
  String.raw`(?<![\d/.:])(\d{1,2})/(\d{1,2})(?![\d/.])`, // 6,7
  String.raw`(?<!\d)(\d{1,2})\s*일\s*\(\s*([일월화수목금토])(?:요일)?\s*\)`, // 8,9
  String.raw`(다다음|다음|이번)\s*주\s*([일월화수목금토])요일`, // 10,11
  String.raw`(오늘|내일|모레)`, // 12
].join('|'), 'g')

function readDate(match: RegExpMatchArray, base: number) {
  const [, y, m, d, month, day, slashMonth, slashDay, only, weekday, week, weekName, relative] = match
  if (y) return utc(+y, +m, +d)
  if (month) return withoutYear(base, +month, +day)
  if (slashMonth) return withoutYear(base, +slashMonth, +slashDay)
  if (only) return dayWithWeekday(base, +only, WEEKDAYS.indexOf(weekday))
  if (week) {
    const monday = base - (new Date(base).getUTCDay() + 6) % 7 * DAY
    const weeks = week === '이번' ? 0 : week === '다음' ? 1 : 2
    return monday + (weeks * 7 + (WEEKDAYS.indexOf(weekName) + 6) % 7) * DAY
  }
  return base + ['오늘', '내일', '모레'].indexOf(relative) * DAY
}

const HALF = '(오전|오후|아침|낮|저녁|밤)'
// 시각 하나: [오전·오후] 14:00 | 14시 | 2시 30분 | 2시 반
const CLOCK = String.raw`${HALF}?\s*(?<!\d)(\d{1,2})(?::(\d{2})|\s*시(?!간)(?:\s*(\d{1,2})\s*분|\s*(반))?)`
const RANGE = String.raw`\s*(?:~|∼|〜|–|—|-|부터)\s*`
// 범위의 앞 시각은 "14~16시"처럼 '시' 없이도 쓴다.
const TIMES = new RegExp(String.raw`(?:${CLOCK}|${HALF}?\s*(?<![\d:/.])(\d{1,2})(?=\s*[~∼〜–—-]\s*\d{1,2}\s*시))(?:${RANGE}${CLOCK})?`)

function clock(half: string | undefined, hour: number, minute: number, colon: boolean) {
  if (half === '오전' || half === '아침') { if (hour === 12) hour = 0 }
  else if (half === '오후' || half === '저녁' || half === '밤') { if (hour < 12) hour += 12 }
  else if (half === '낮') { if (hour < 6) hour += 12 }
  else if (!colon && hour >= 1 && hour <= 7) hour += 12
  return hour < 24 && minute < 60 ? hour * 60 + minute : null
}
const hhmm = (minutes: number | null) => minutes === null ? ''
  : String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')

function readTimes(text: string) {
  const match = text.match(TIMES)
  if (!match) return null
  const [, half, hour, colon, minute, half30, bareHalf, bare, endHalf, endHour, endColon, endMinute, endHalf30] = match
  const start = clock(half ?? bareHalf, +(hour ?? bare), +(colon ?? minute ?? (half30 ? 30 : 0)), !!colon)
  if (start === null) return null
  let end: number | null = null
  if (endHour) {
    end = clock(endHalf, +endHour, +(endColon ?? endMinute ?? (endHalf30 ? 30 : 0)), !!endColon)
    // 끝 시각이 시작보다 이르면 오후로 본다. 예: 10시~1시
    if (end !== null && end <= start && end + 720 > start && end + 720 < 1440) end += 720
    if (end !== null && end <= start) end = null
  }
  return { startTime: hhmm(start), endTime: hhmm(end) }
}

const VENUE = '[가-힣A-Za-z0-9-]*(?:관|동|호|실|센터|홀|룸|층|장|랩)(?:\\s*[A-Z](?![A-Za-z]))?'
function readPlace(line: string) {
  const labelled = line.match(/장소\s*[:：]\s*(.+)/)
  // 뒤에 이어지는 다른 항목("· 제출: …", ", …")은 잘라낸다.
  if (labelled) return labelled[1].split(/\s*(?:[|,]|\s\/\s|·\s*[^·:：]*[:：])/)[0].replace(/[.\s]+$/, '')
  return line.match(/온라인\s*\([^)]*\)/)?.[0]
    ?? line.match(new RegExp(`((?:${VENUE}\\s+){0,3}${VENUE})에서`))?.[1] ?? ''
}

const GENERIC = /^(일시|일자|날짜|시간|기간|장소|일정|때|마감|마감일)$/
function labelBefore(text: string) {
  const label = text.match(/^[\s•\-*·▶■□○●]*([^:：]{1,40}?)\s*[:：]\s*$/)?.[1] ?? ''
  return GENERIC.test(label) ? '' : label
}

export function extractSchedule(body: string, baseDate: string): ExtractedSchedule[] {
  const [year, month, day] = baseDate.split('-').map(Number)
  const base = utc(year, month, day)
  if (base === null) throw new Error('기준 날짜는 YYYY-MM-DD 형식이어야 합니다.')
  const named = body.match(/(?:행사명|행사|제목)\s*[:：]\s*(.+)/)?.[1].trim() ?? ''
  const found: ExtractedSchedule[] = []
  let pendingPlace = ''

  for (const line of body.split(/\r?\n/)) {
    const dates = [...line.matchAll(DATE)].flatMap(match => {
      const time = readDate(match, base)
      return time === null ? [] : [{ time, from: match.index, to: match.index + match[0].length }]
    })
    const place = readPlace(line)
    if (!dates.length) {
      // 날짜 없는 줄의 시각·장소는 바로 앞 일정의 빈칸을 채운다.
      const last = found.at(-1)
      const times = readTimes(line)
      if (last && times && !last.startTime) Object.assign(last, times)
      if (place) {
        if (last && !last.place) last.place = place
        else if (!last) pendingPlace = place
      }
      continue
    }
    dates.forEach((date, index) => {
      // 시각은 그 날짜 뒤(첫 날짜는 앞도)에서 찾는다.
      const after = line.slice(date.to, dates[index + 1]?.from)
      const times = readTimes(after) ?? (index === 0 ? readTimes(line.slice(0, date.from)) : null)
      found.push({
        title: labelBefore(line.slice(dates[index - 1]?.to ?? 0, date.from)) || named,
        day: iso(date.time),
        startTime: times?.startTime ?? '',
        endTime: times?.endTime ?? '',
        place: place || pendingPlace,
      })
    })
  }
  return found.filter((item, index) =>
    found.findIndex(other => other.day === item.day && other.startTime === item.startTime) === index)
}

export const ruleExtractor: ScheduleExtractor = async (body, baseDate) => extractSchedule(body, baseDate)
