import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMeetingProposal } from '../src/meetingProposal.ts'

const propose = text => parseMeetingProposal(text, '2026-12-29')

test('a request to open the draft without a date leaves the existing schedule alone', () => {
  assert.equal(propose('다음 회의 일정을 잡아줘'), undefined)
})

test('the suggested follow-up across New Year resolves in the next calendar year', () => {
  assert.deepEqual(propose('1월 5일 10:00에 다시 만나요'), { day: '2027-01-05', time: '10:00' })
})

for (const [input, day, time] of [
  ['다음 회의는 12월 30일 오후 3시 5분', '2026-12-30', '15:05'],
  ['다음 회의 12월31일오전12시', '2026-12-31', '00:00'],
  ['다음 회의 1월 1일 오후 12:30', '2027-01-01', '12:30'],
  ['다음 회의 2028년 2월 29일 23시 59분', '2028-02-29', '23:59'],
]) {
  test('GO reads a valid meeting date and time from ' + input, () => {
    assert.deepEqual(propose(input), { day, time })
  })
}

for (const value of [
  '2월 30일 10시', '2월 29일 10시', '12월 0일 10시', '0월 2일 10시', '13월 1일 10시',
  '1월 5일 24시', '1월 5일 오전 0시', '1월 5일 오후 13시', '1월 5일 10시 60분',
  '1월 5일 10:75', '1월 5일 10:000', '1월 5일 10:', '1월 5일 10시 -5분',
  '101월 1일 10시', '-1월 1일 10시', '1월 5일', '오전 10시', '내일', '금요일 오후',
  '1월 5일 10시 또는 11시',
]) {
  test('GO asks for a correction instead of applying a partial or invalid schedule for ' + value, () => {
    const result = propose('다음 회의 ' + value)
    assert.ok(result?.error)
    assert.equal(result.day, undefined)
    assert.equal(result.time, undefined)
  })
}
