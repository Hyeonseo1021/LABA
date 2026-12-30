import test from 'node:test'
import assert from 'node:assert/strict'
import { elapsedMs, moveToPresenter, reconcilePresentation, resetTimer, toggleTimer } from '../src/seminarProgress.ts'

const a = { presenterId: 'a', materialIds: ['first'] }
const b = { presenterId: 'b', materialIds: [] }
const first = () => reconcilePresentation(undefined, [a, b])

test('an unconfigured seminar has no timer or current speaker', () => {
  assert.equal(reconcilePresentation(undefined, undefined), undefined)
})

test('the first speaker starts with a stopped clock', () => {
  const stage = first()
  assert.equal(stage.presenterId, 'a')
  assert.equal(elapsedMs(stage, 9000), 0)
})

test('a running clock survives a persisted record and calculates from actual time', () => {
  const started = toggleTimer(first(), 1000)
  const restored = JSON.parse(JSON.stringify(started))
  assert.equal(elapsedMs(restored, 70_155), 69_155)
})

test('pausing and resuming excludes time spent paused', () => {
  const paused = toggleTimer(toggleTimer(first(), 1200), 2450)
  const resumed = toggleTimer(paused, 2900)
  assert.equal(elapsedMs(resumed, 4000), 2350)
})

test('switching speakers stops the previous clock and restores their separate times', () => {
  const speakerB = moveToPresenter(toggleTimer(first(), 150), 'b', 1000)
  assert.equal(elapsedMs(speakerB, 5000), 0)
  const speakerA = moveToPresenter(toggleTimer(speakerB, 5000), 'a', 5200)
  assert.equal(elapsedMs(speakerA, 6000), 850)
  assert.equal(elapsedMs(moveToPresenter(speakerA, 'b', 7000), 8000), 200)
})

test('reset only clears the active presenter and stops timing', () => {
  const speakerB = moveToPresenter(toggleTimer(first(), 0), 'b', 500)
  const reset = resetTimer(toggleTimer(speakerB, 1000))
  assert.equal(elapsedMs(reset, 5000), 0)
  assert.equal(elapsedMs(moveToPresenter(reset, 'a', 5100), 6000), 500)
})

test('moving the current speaker keeps their running timer', () => {
  const running = toggleTimer(first(), 200)
  const reordered = reconcilePresentation(running, [b, a])
  assert.equal(reordered.presenterId, 'a')
  assert.equal(elapsedMs(reordered, 2200), 2000)
})

test('removing the current speaker picks the first remaining speaker without starting their clock', () => {
  const running = toggleTimer(first(), 0)
  const removed = reconcilePresentation(running, [b])
  assert.equal(removed.presenterId, 'b')
  assert.equal(elapsedMs(removed, 1900), 0)
  assert.equal(reconcilePresentation(removed, []), undefined)
})
