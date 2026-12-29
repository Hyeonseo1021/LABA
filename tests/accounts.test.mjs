import test from 'node:test'
import assert from 'node:assert/strict'
import { activeUser, emptyDirectory, readDevice, saveDevice, spaceFor, startScreen, toDirectory } from '../src/accounts.ts'
import { saveRobot } from '../src/robot.ts'

const account = { id: 'me', email: 'me@example.test', name: '연구자' }
const member = (userId, role = 'member', needsProfile = false) =>
  ({ userId, role, name: userId, department: '', position: '', needsProfile })
const lab = (id, ...members) => ({ id, name: 'GoLab', institution: '학교', members })
const noDevice = { users: {}, labs: {} }
const directory = (labs, device = noDevice) => toDirectory(account, { labs }, device)

function memoryStorage() {
  const saved = new Map()
  return { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
}

test('the first screen follows the session and memberships', () => {
  assert.equal(startScreen(emptyDirectory()).page, 'signup')
  assert.equal(startScreen(directory([])).page, 'first')
  assert.deepEqual(startScreen(directory([lab('a', member('me'))])), { page: 'archive', labId: 'a' })
  assert.deepEqual(startScreen(directory([lab('a', member('me', 'member', true))])), { page: 'profile', labId: 'a' })
})

test('several labs open the last one unless it is gone or the user wants to choose', () => {
  const data = directory([lab('a', member('me', 'owner')), lab('b', member('me'))])
  assert.equal(startScreen(data).page, 'select')
  activeUser(data).lastLab = 'b'
  assert.deepEqual(startScreen(data), { page: 'archive', labId: 'b' })
  activeUser(data).chooseOnStart = true
  assert.equal(startScreen(data).page, 'select')
  activeUser(data).chooseOnStart = false
  activeUser(data).lastLab = 'removed'
  assert.equal(startScreen(data).page, 'select')
})

test('server roles are shown in Korean and only joined labs can be opened', () => {
  const data = directory([lab('a', member('boss', 'owner'), member('me', 'admin'))])
  assert.deepEqual(data.labs[0].members.map(m => m.role), ['대표자', '관리자'])
  assert.equal(spaceFor(data, 'a').member.userId, 'me')
  assert.throws(() => spaceFor(data, 'other'))
})

test('settings on this PC survive a reload without touching other accounts or labs', () => {
  const storage = memoryStorage()
  const labs = [lab('a', member('me', 'owner'), member('other'))]
  storage.setItem('laba.device.v1', JSON.stringify({
    users: { other: { lastLab: 'z' } }, labs: { z: { robots: [], lastRobot: {} }, a: { lastRobot: { other: 'R-1' } } },
  }))
  const data = directory(labs, readDevice(storage))
  activeUser(data).lastLab = 'a'
  saveRobot(data, 'a', { type: 'add', robot: { id: 'R-2', name: '로봇', location: '', model: '' } })
  saveRobot(data, 'a', { type: 'select', id: 'R-2' })
  saveDevice(data, storage)
  const device = readDevice(storage)
  assert.deepEqual(device.users.other, { lastLab: 'z' })
  assert.ok(device.labs.z)
  const again = directory(labs, device)
  assert.equal(activeUser(again).lastLab, 'a')
  assert.equal(again.labs[0].robots[0].id, 'R-2')
  assert.deepEqual(again.labs[0].members.map(m => m.lastRobotId), ['R-2', 'R-1'])
  assert.ok(!storage.getItem('laba.device.v1').includes(account.email))
})
