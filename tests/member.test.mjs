import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activity, maskAccount, maskAddress, maskBirth, rankOf } from '../src/member.ts'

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
