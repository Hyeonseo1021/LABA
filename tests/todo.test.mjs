import { test } from 'node:test'
import assert from 'node:assert/strict'
import { achievement, doneRate, sortTasks, status, weekDue } from '../src/todo.ts'

const task = (id, day, extra = {}) => ({ id, day, title: id, done: false, ...extra })
const today = new Date('2026-12-31T12:00:00') // 목요일

test('progress counts checked tasks', () => {
  assert.equal(doneRate(Array.from({ length: 9 }, (_, i) => task(String(i), '2026-12-31', { done: i < 6 }))), 67)
  assert.equal(doneRate([]), undefined)
})

test('open tasks come first and older tasks without priority count as normal', () => {
  const tasks = [
    task('done', '2026-12-31', { done: true, priority: '높음' }),
    task('low', '2026-12-31', { priority: '낮음', time: '09:00' }),
    task('old', '2026-12-31'),
    task('high', '2026-12-31', { priority: '높음', time: '18:00' }),
  ]
  assert.deepEqual(sortTasks(tasks, 'priority').map(t => t.id), ['high', 'old', 'low', 'done'])
  assert.deepEqual(sortTasks(tasks, 'time').map(t => t.id), ['low', 'high', 'old', 'done'])
})

test('status and this week deadlines follow the date across the new year', () => {
  assert.equal(status(task('a', '2026-12-31', { time: '18:00' }), '2026-12-31'), '오늘 마감')
  assert.equal(status(task('a', '2026-12-31'), '2026-12-31'), '대기')
  assert.equal(status(task('a', '2026-12-30'), '2026-12-31'), '지남')
  const tasks = [task('next', '2027-01-02'), task('after', '2027-01-03'), task('past', '2026-12-28'), task('before', '2026-12-26')]
  assert.deepEqual(weekDue(tasks, today).map(t => t.id), ['past', 'next'])
})

test('the achievement chart covers seven days and compares with the seven before', () => {
  const tasks = [
    task('a', '2026-12-31', { done: true }), task('b', '2026-12-30'),
    task('c', '2026-12-24', { done: true }), task('d', '2026-12-23'), task('e', '2026-12-23'),
  ]
  const report = achievement(tasks, today)
  assert.equal(report.days.length, 7)
  assert.equal(report.days[0].day, '2026-12-25')
  assert.equal(report.average, 50)
  assert.equal(report.change, 0)
  assert.equal(achievement([], today).average, undefined)
})
