import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractSchedule, ruleExtractor } from '../src/extractSchedule.ts'

const base = '2026-10-10' // 토요일
const one = text => extractSchedule(text, base)[0]
const day = text => one(text)?.day
const times = text => { const found = one('10월 28일 ' + text); return [found.startTime, found.endTime] }
const place = text => one('10월 28일\n' + text).place

test('날짜 표현', () => {
  for (const text of ['10월 28일', '10/28', '2026.10.28', '2026. 10. 28.', '2026-10-28', '2026년 10월 28일', '28일(수)'])
    assert.equal(day(text), '2026-10-28', text)
  assert.equal(day('내일'), '2026-10-11')
  assert.equal(day('다음 주 수요일'), '2026-10-14')
  assert.equal(day('이번 주 수요일'), '2026-10-07')
})

test('연도와 달은 기준 날짜로 정한다', () => {
  assert.equal(extractSchedule('1월 5일', '2026-12-31')[0].day, '2027-01-05')
  assert.equal(extractSchedule('12월 30일', '2026-12-31')[0].day, '2026-12-30')
  assert.equal(extractSchedule('6일(수)', '2026-12-31')[0].day, '2027-01-06')
  assert.deepEqual(extractSchedule('2월 30일, 13/45, 3일 동안 24시간', base), [])
  assert.throws(() => extractSchedule('10/28', '어제'))
})

test('시간 표현', () => {
  assert.deepEqual(times('14:00'), ['14:00', ''])
  assert.deepEqual(times('14시'), ['14:00', ''])
  assert.deepEqual(times('오후 2시'), ['14:00', ''])
  assert.deepEqual(times('2시 30분'), ['14:30', ''])
  assert.deepEqual(times('14:00~17:00'), ['14:00', '17:00'])
  assert.deepEqual(times('14:00–17:00'), ['14:00', '17:00'])
  assert.deepEqual(times('오후 2시부터 5시까지'), ['14:00', '17:00'])
  assert.deepEqual(times('14~16시'), ['14:00', '16:00'])
  assert.deepEqual(times('10시~1시'), ['10:00', '13:00'])
  assert.deepEqual(times('오전 9시 반'), ['09:30', ''])
  assert.deepEqual(times('2시간 진행'), ['', ''])
})

test('장소 표현', () => {
  assert.equal(place('장소: 공학관 301호'), '공학관 301호')
  assert.equal(place('• 장소: 공학관 301호 · 발표 자료 제출: 추후 안내'), '공학관 301호')
  assert.equal(place('공학관 301호에서 진행합니다'), '공학관 301호')
  assert.equal(place('온라인(Zoom)'), '온라인(Zoom)')
  assert.equal(place('장소: 온라인(Zoom)'), '온라인(Zoom)')
})

test('공지 본문 전체에서 여러 일정을 찾고 못 찾은 항목은 비운다', () => {
  const body = ['안녕하세요.', '• 일시: 2026년 10월 28일 (수) 14:00–17:00', '• 장소: 공학관 301호 대회의실',
    '• 발표: 팀별 15분 발표', '자료 제출 마감: 10/26(월)'].join('\n')
  assert.deepEqual(extractSchedule(body, base), [
    { title: '', day: '2026-10-28', startTime: '14:00', endTime: '17:00', place: '공학관 301호 대회의실' },
    { title: '자료 제출 마감', day: '2026-10-26', startTime: '', endTime: '', place: '' },
  ])
  assert.deepEqual(extractSchedule('행사명: 중간 발표회\n10월 28일\n시간: 오후 2시', base)[0],
    { title: '중간 발표회', day: '2026-10-28', startTime: '14:00', endTime: '', place: '' })
  assert.deepEqual(extractSchedule('일정은 추후 안내합니다.', base), [])
})

test('LLM 방식과 같은 모양의 함수로도 부를 수 있고 결과가 항상 같다', async () => {
  const body = '다음 주 수요일 오후 2시, 공학관 301호에서'
  assert.deepEqual(await ruleExtractor(body, base), extractSchedule(body, base))
  assert.deepEqual(extractSchedule(body, base), extractSchedule(body, base))
})
