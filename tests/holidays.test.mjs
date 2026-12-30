import { test } from 'node:test'
import assert from 'node:assert/strict'
import { holidays } from '../src/holidays.ts'

test('every holiday is a real date in 2026 or 2027', () => {
  for (const day of Object.keys(holidays)) {
    assert.match(day, /^202[67]-\d{2}-\d{2}$/)
    assert.equal(new Date(day + 'T00:00:00Z').toISOString().slice(0, 10), day)
  }
})

test('lunar holidays and substitute days are listed', () => {
  for (const day of ['2026-02-16', '2026-02-18', '2026-09-24', '2026-09-26', '2027-02-06', '2027-02-09',
    '2027-09-14', '2027-09-16', '2026-03-02', '2027-10-11', '2027-12-27']) assert.ok(holidays[day], day)
  assert.equal(holidays['2027-06-07'], undefined) // 현충일은 대체공휴일이 없다.
})
