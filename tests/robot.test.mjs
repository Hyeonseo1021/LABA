import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyDirectory, spaceFor } from '../src/accounts.ts'
import { migrateRobots } from '../src/legacyDirectory.ts'
import { createLab } from './fixtures.mjs'
import { currentRobot, previewStatus, previewResponse, requestChange, robotStatus, saveRobot } from '../src/robot.ts'

const sample = { id: '  R-32 ', name: '  연구실 로봇 ', model: '  ', location: ' 회의실 ' }
const add = robot => ({ type: 'add', robot })
const edit = (id, robot) => ({ type: 'edit', id, robot })
const select = id => ({ type: 'select', id })
const remove = id => ({ type: 'remove', id })

function setup() {
  const data = emptyDirectory()
  data.session = 'owner'
  data.accounts.push({ id: 'owner', name: '대표자' })
  const first = createLab(data, '연구실', '대학')
  const second = createLab(data, '연구실', '대학')
  return { data, first, second }
}

test('registration survives reload, stays within a lab and contains no simulated readings', () => {
  const { data, first, second } = setup()
  assert.equal(currentRobot(spaceFor(data, first)), undefined)
  saveRobot(data, first, add({ ...sample, ...previewStatus(null, 'online', 1) }))
  const restored = JSON.parse(JSON.stringify(data))
  assert.deepEqual(currentRobot(spaceFor(restored, first)), { id: 'R-32', name: '연구실 로봇', model: '', location: '회의실' })
  assert.equal(currentRobot(spaceFor(restored, second)), undefined)
  saveRobot(restored, second, add({ ...sample, id: 'Z-18' }))
  saveRobot(restored, first, remove('R-32'))
  assert.equal(currentRobot(spaceFor(restored, first)), undefined)
  assert.equal(currentRobot(spaceFor(restored, second)).id, 'Z-18')
})

test('migrates a single saved device exactly once and preserves it when adding another', () => {
  const { data, first } = setup()
  const space = spaceFor(data, first)
  const legacy = { ...sample, id: 'R-01', name: '기존 로봇' }
  space.lab.robot = legacy
  assert.equal(migrateRobots(data), true)
  assert.equal(migrateRobots(data), false)
  assert.equal(space.lab.robot, undefined)
  assert.deepEqual(currentRobot(space), legacy)
  saveRobot(data, first, add(sample))
  assert.equal(currentRobot(space).id, 'R-32')
  assert.equal(space.lab.robots.length, 2)
  assert.deepEqual(space.lab.robots[0], legacy)
})

test('selection is per member and lab, follows an ID correction and falls back after removal', () => {
  const { data, first, second } = setup()
  const one = spaceFor(data, first)
  one.lab.members.push({ userId: 'reader', role: '구성원' })
  saveRobot(data, first, add(sample))
  saveRobot(data, first, add({ ...sample, id: 'B' }))
  saveRobot(data, first, add({ ...sample, id: 'C' }))
  saveRobot(data, second, add(sample))
  data.session = 'reader'
  assert.equal(currentRobot(spaceFor(data, first)).id, 'R-32')
  saveRobot(data, first, select('B'))
  assert.equal(currentRobot(one).id, 'C')
  data.session = 'owner'
  saveRobot(data, first, edit('B', { ...sample, id: 'B-2' }))
  saveRobot(data, first, select('C'))
  assert.equal(currentRobot(spaceFor(data, second)).id, 'R-32')
  const copy = JSON.parse(JSON.stringify(data))
  copy.session = 'reader'
  assert.equal(currentRobot(spaceFor(copy, first)).id, 'B-2')
  saveRobot(data, first, remove('B-2'))
  assert.equal(currentRobot(one).id, 'C')
  assert.deepEqual(one.lab.robots.map(r => r.id), ['R-32', 'C'])
  data.session = 'reader'
  assert.equal(currentRobot(spaceFor(data, first)).id, 'R-32')
})

test('rejects duplicate IDs and missing targets without overwriting another device', () => {
  const { data, first } = setup()
  saveRobot(data, first, add(sample))
  saveRobot(data, first, add({ ...sample, id: 'B' }))
  const initial = structuredClone(data)
  for (const action of [add({ ...sample, id: ' r-32' }), edit('B', sample), edit('gone', sample), remove('gone'), select('gone')]) {
    assert.throws(() => saveRobot(data, first, action))
    assert.deepEqual(data, initial)
  }
})

test('only owners and managers can change the registration for their own lab', () => {
  const { data, first, second } = setup()
  const lab = spaceFor(data, first).lab
  lab.members.push({ userId: 'admin', role: '관리자' }, { userId: 'reader', role: '구성원' })
  data.session = 'reader'
  assert.throws(() => saveRobot(data, first, add(sample)), /관리자/)
  data.session = 'admin'
  saveRobot(data, first, add(sample))
  saveRobot(data, first, edit('R-32', { ...sample, name: '수정' }))
  assert.throws(() => saveRobot(data, second, add(sample)), /참여/)
  assert.throws(() => saveRobot(data, second, select('R-32')), /참여/)
  data.session = 'reader'
  assert.throws(() => saveRobot(data, first, remove('R-32')), /관리자/)
  assert.throws(() => saveRobot(data, first, edit('R-32', sample)), /관리자/)
  assert.equal(currentRobot(spaceFor(data, first)).name, '수정')
})

test('invalid edits preserve the last registration', () => {
  const { data, first } = setup()
  saveRobot(data, first, add(sample))
  const initial = structuredClone(data)
  for (const change of [{ id: ' ' }, { id: 'R 1' }, { name: ' ' }, { name: '가'.repeat(33) }, { model: 'a'.repeat(49) }]) {
    assert.throws(() => saveRobot(data, first, edit('R-32', { ...sample, ...change })))
    assert.deepEqual(data, initial)
  }
})

test('an unregistered robot has no readings, active mode or inferred power state', () => {
  const status = robotStatus(null)
  assert.equal(status.power, '확인 불가')
  assert.equal(status.connected, false)
  assert.equal(status.charge, null)
  assert.equal(status.mode, undefined)
})

test('preview changes apply once after acknowledgement and preserve independent preferences', () => {
  const original = previewStatus(null, 'online', 100)
  const pending = requestChange(original, { mode: 'meeting' })
  assert.equal(robotStatus(pending).mode, 'assistant')
  assert.equal(requestChange(pending, { chime: false }), pending)
  const accepted = previewResponse(pending, 200)
  assert.equal(robotStatus(accepted).mode, 'meeting')
  assert.equal(accepted.receivedAt, 200)
  assert.equal(previewResponse(accepted, 201), accepted)
  const changed = previewResponse(requestChange(accepted, { chime: false }), 300)
  assert.deepEqual(changed.settings, { mode: 'meeting', volume: '보통', chime: false })
})

test('lost contact cancels outstanding writes, preserves the last receipt and locks controls', () => {
  const pending = requestChange(previewStatus(null, 'online', 100), { volume: '크게' })
  const lost = previewStatus(pending, 'lost', 200)
  assert.equal(lost.receivedAt, 100)
  assert.equal(robotStatus(lost).power, '확인 불가')
  assert.equal(robotStatus(lost).charge, null)
  assert.equal(previewResponse(lost, 210), lost)
  assert.equal(requestChange(lost, { chime: false }), lost)
  const off = previewStatus(lost, 'off', 250)
  assert.equal(robotStatus(off).power, '꺼짐')
  assert.equal(robotStatus(off).mode, undefined)
  assert.equal(requestChange(off, { mode: 'meeting' }), off)
  const back = previewStatus(off, 'charging', 300)
  assert.equal(robotStatus(back).batteryLabel, '충전 중')
  assert.equal(back.receivedAt, 300)
  assert.equal(back.settings.volume, '보통')
})

test('failure keeps the previous settings and allows a retry', () => {
  const ready = previewStatus(null, 'fail', 100)
  const failed = previewResponse(requestChange(ready, { volume: '작게' }), 200)
  assert.equal(failed.settings.volume, '보통')
  assert.equal(failed.receivedAt, 100)
  assert.deepEqual(failed.failed, { volume: '작게' })
  const success = previewResponse(requestChange(failed, failed.failed), 300)
  assert.equal(success.settings.volume, '작게')
  assert.equal(success.failed, undefined)
  assert.equal(previewStatus(null, 'online', 400).settings.volume, '보통')
})
