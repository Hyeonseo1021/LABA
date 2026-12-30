import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activity, freeSlots, maskAccount, maskAddress, maskBirth, publicEvents, rankOf } from '../src/member.ts'

test('positions are grouped for the filter', () => {
  assert.deepEqual(['교수', '박사과정', '석박사통합과정', '석사과정', '학부연구생', '연구원', ''].map(rankOf),
    ['교수', '박사', '박사', '석사', '학부연구생', undefined, undefined])
})

test('private values are masked for other people', () => {
  assert.equal(maskBirth('1998-03-02'), '1998.**.**')
  assert.equal(maskAccount('국민 123-456-5678'), '국민 123-****-5678')
  assert.equal(maskAccount('12345678901'), '123-****-8901')
  assert.equal(maskAccount('국민 1234567'), '국민 ****')
  assert.equal(maskAddress('고창군 고창읍 중앙로 1'), '고창군 고창읍 ****')
  assert.equal(maskAddress('고창군 고창읍'), '고창군 ****')
  assert.equal(maskAddress('서울시관악구관악로1'), '****')
})

test('activity counts this month up to today', () => {
  const meeting = (extra) => ({ id: 'm', kind: '미팅', title: '', day: '2026-12-01', time: '10:00', place: '', ownerId: 'a', ...extra })
  const meetings = [meeting({}), meeting({ day: '2026-11-24', repeat: 'weekly', ownerId: 'b', guests: ['a'] }),
    meeting({ day: '2026-12-20' }), meeting({ kind: '세미나' }), meeting({ ownerId: 'b' })]
  const notice = (extra) => ({ id: 'n', title: '', body: '', author: '', read: [], authorId: 'a', createdAt: '2026-12-02T09:00:00', ...extra })
  const notices = [notice({}), notice({ draft: true }), notice({ createdAt: '2026-11-30T09:00:00' }), notice({ authorId: 'b' }), notice({ createdAt: undefined })]
  const tasks = [{ id: '1', day: '2026-12-03', title: '', done: true }, { id: '2', day: '2026-12-03', title: '', done: false }]
  // 1일 회의 1번 + 화요일 반복 회의(1, 8, 15일) 3번. 20일 회의는 아직이다.
  assert.deepEqual(activity(meetings, notices, tasks, 'a', new Date('2026-12-15T12:00:00')), { meetings: 4, tasks: 1, notices: 1 })
  assert.equal(activity(meetings, notices, undefined, 'a', new Date('2026-12-15T12:00:00')).tasks, undefined)
})

const event = (extra) => ({ id: 'e', kind: '미팅', title: '', day: '2026-12-28', time: '09:00', place: '', ownerId: 'a', ...extra })
const times = (slots) => slots.map(slot => slot.day.slice(5) + ' ' + slot.time)

test('public events hide private ones and other people', () => {
  const list = [event({ id: '1' }), event({ id: '2', kind: '개인' }), event({ id: '3', ownerId: 'b', guests: ['a'] }),
    event({ id: '4', ownerId: 'b', kind: '세미나' })]
  assert.deepEqual(publicEvents(list, 'a').map(item => item.id), ['1', '3'])
})

test('free slots take the first free hour of each day', () => {
  const monday = new Date('2026-12-28T08:00:00')
  const list = [
    event({ endTime: '10:30' }), // 월 09:00–10:30
    event({ ownerId: 'b', time: '11:00' }), // 종료 시간이 없으면 11:00–12:00
    event({ kind: '세미나', ownerId: 'z', day: '2026-12-29', time: '09:00', endTime: '11:00' }),
    event({ kind: '개인', day: '2026-12-30' }),
    event({ ownerId: 'z', day: '2026-12-30' }), // 관련 없는 사람의 회의
  ]
  assert.deepEqual(times(freeSlots(list, ['a', 'b'], monday)), ['12-28 12:00', '12-29 11:00', '12-30 09:00'])
  assert.deepEqual(times(freeSlots(list, ['a'], monday, 1)), ['12-28 11:00'])
})

test('free slots stay in the weekdays still left this week', () => {
  // 목요일 16:30: 오늘 17시 하나뿐. 1월 1일은 신정이다.
  assert.deepEqual(times(freeSlots([], ['a'], new Date('2026-12-31T16:30:00'))), ['12-31 17:00'])
  assert.deepEqual(freeSlots([], ['a'], new Date('2027-01-02T08:00:00')), [])
  assert.equal(freeSlots([], ['a'], new Date('2027-01-03T08:00:00'))[0].day, '2027-01-04')
  // 매주 반복 회의가 하루를 다 채우면 그날은 빠진다.
  const weekly = event({ day: '2026-12-21', repeat: 'weekly', endTime: '18:00' })
  assert.equal(freeSlots([weekly], ['a'], new Date('2026-12-28T08:00:00'))[0].day, '2026-12-29')
})

test('free slots skip Korean holidays', () => {
  const days = (now) => freeSlots([], ['a'], new Date(now + 'T08:00:00')).map(slot => slot.day)
  assert.deepEqual(days('2027-02-08'), ['2027-02-10', '2027-02-11', '2027-02-12']) // 설 연휴와 대체공휴일
  assert.deepEqual(days('2027-09-13'), ['2027-09-13', '2027-09-17']) // 추석 연휴
  assert.deepEqual(days('2026-09-21'), ['2026-09-21', '2026-09-22', '2026-09-23'])
})
