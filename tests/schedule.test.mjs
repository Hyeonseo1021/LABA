import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayKey, dueSoon, eventsFor, monthCells, monthStats, onDay, reminderList, shiftMonth, visibleEvents } from '../src/schedule.ts'

const date = text => new Date(text + 'T12:00:00')
const lab = { id: 'a', ownerId: 'u', title: '회의', kind: '미팅', day: '2026-10-10', time: '16:00' }
const mine = { ...lab, id: 'b', kind: '개인', time: '13:00' }

test('month navigation keeps the day where possible and handles leap years and December', () => {
  assert.equal(dayKey(shiftMonth(date('2028-01-31'),1)), '2028-02-29')
  assert.equal(dayKey(shiftMonth(date('2028-12-31'),1)), '2029-01-31')
  assert.equal(dayKey(shiftMonth(date('2027-01-10'),-1)), '2026-12-10')
  const cells = monthCells(date('2026-10-10'))
  assert.equal(cells.length, 35)
  assert.equal(cells.slice(0,4).every(value => value === null), true)
  assert.equal(dayKey(cells[13]), '2026-10-10')
  assert.equal(monthCells(date('2026-08-01')).length, 42)
})
test('personal calendar entries are isolated and shared calendar entries are ordered by time', () => {
  const all = [lab, mine, {...mine, id:'c', ownerId:'another'}]
  const visible = visibleEvents(all, 'u')
  assert.deepEqual(eventsFor(visible, date(lab.day)), [mine, lab])
  assert.deepEqual(eventsFor(visible, date(lab.day), '미팅'), [lab])
  assert.deepEqual(eventsFor(visible, date(lab.day), '세미나'), [])
  assert.deepEqual(eventsFor(visible, date('2026-10-11')), [])
  assert.equal(all.length, 3)
})
test('repeat starts on the selected date and monthly dates never overflow into another month', () => {
  const weekly = { ...lab, repeat:'weekly' }
  assert.equal(onDay(weekly, date('2026-10-03')), false)
  assert.equal(onDay(weekly, date('2026-10-17')), true)
  const monthly = { ...lab, repeat:'monthly', day:'2026-01-31' }
  assert.equal(onDay(monthly, date('2026-02-28')), false)
  assert.equal(onDay(monthly, date('2026-03-03')), false)
  assert.equal(onDay(monthly, date('2026-03-31')), true)
})
test('reminders are shown only to their author during the lead time including across midnight', () => {
  const events = [{ ...lab, reminder:60, time:'00:20' }]
  const now = new Date('2026-10-09T23:30:00')
  assert.deepEqual(reminderList(events,'u',now), ['내일 00:20 · 회의'])
  assert.deepEqual(reminderList(events,'another',now), [])
  assert.deepEqual(reminderList(events,'u',date('2026-10-09')), [])
  assert.deepEqual(reminderList(events,'u',date(lab.day)), [])
})
test('dashboard numbers count each repeat and compare with the previous month', () => {
  const events = [
    { ...lab, id: 'weekly', day: '2026-11-05', repeat: 'weekly' },
    { ...lab, id: 'talk', kind: '세미나', day: '2026-12-10' },
  ]
  // 2026-12-31(목): 12월 목요일은 5번, 11월은 4번
  assert.deepEqual(monthStats(events, date('2026-12-31')), {
    month: { value: 6, change: 2 },
    meetings: { value: 1, change: 0 },
    seminars: { value: 1, change: 1 },
  })
  const rows = [
    { percent: 50, due: '2026-12-31' }, { percent: 0, due: '2027-01-07' },
    { percent: 0, due: '2027-01-08' }, { percent: 100, due: '2027-01-02' }, { percent: 0, due: '' },
  ]
  assert.equal(dueSoon(rows, date('2026-12-31')), 2)
})
