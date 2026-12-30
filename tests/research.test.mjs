import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dday, periodPercent, researchSummary, sortStudies, statusOf } from '../src/research.ts'

const today = '2026-12-31'
const row = (id, extra = {}) => ({ row: { id, percent: 50, due: '', ...extra } })

test('the period follows the start and due dates', () => {
  assert.equal(periodPercent('2026-12-21', '2027-01-10', today), 50)
  assert.equal(periodPercent('2027-01-01', '2027-02-01', today), 0)
  assert.equal(periodPercent('2026-01-01', '2026-02-01', today), 100)
  assert.equal(periodPercent(undefined, '2027-01-01', today), undefined)
  assert.equal(periodPercent('2027-02-01', '2027-01-01', today), undefined)
  assert.deepEqual(['2027-01-18', today, '2026-12-28', ''].map(due => dday(due, today)), ['D-18', 'D-DAY', 'D+3', ''])
})

test('old records stay in progress until they are overdue', () => {
  assert.equal(statusOf({ id: 'a', percent: 40, due: '' }, today), '진행중')
  assert.equal(statusOf({ id: 'a', percent: 40, due: '2026-12-01' }, today), '지연')
  assert.equal(statusOf({ id: 'a', percent: 100, due: '2026-12-01' }, today), '진행중')
  assert.equal(statusOf({ id: 'a', percent: 40, due: '2026-12-01', status: '검토중' }, today), '검토중')
  assert.equal(statusOf(undefined, today), '진행중')
})

test('the summary skips finished studies and sorting keeps missing values last', () => {
  const studies = [row('none', {}), row('month', { due: today, percent: 80 }), row('late', { due: '2026-11-01', percent: 20 }),
    row('done', { due: today, percent: 100 }), {}]
  assert.deepEqual(researchSummary(studies, today), { active: 4, dueThisMonth: [today], average: 50, delayed: 1 })
  assert.deepEqual(sortStudies(studies, 'due').map(s => s.row?.id), ['late', 'month', 'done', 'none', undefined])
  assert.deepEqual(sortStudies(studies, 'progress').map(s => s.row?.id), ['done', 'month', 'none', 'late', undefined])
})
