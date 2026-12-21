import test from 'node:test'
import assert from 'node:assert/strict'
import {
  acceptInvite, activeUser, createLab, emptyDirectory, issueInvite, login, pendingInvitation,
  register, saveProfile, spaceFor, spacesFor, startScreen,
} from '../src/accounts.ts'

const address = 'owner@example.test'
const password = 'development-password'

async function fixture() {
  const data = emptyDirectory()
  await register(data, address, '대표', password)
  const lab = createLab(data, 'GoLab', '학교')
  return { data, lab }
}

test('new account, logout and returning user with a single lab', async () => {
  const d = emptyDirectory()
  assert.equal(startScreen(d).page, 'signup')
  await register(d, address, '대표', password)
  assert.equal(startScreen(d).page, 'first')
  assert.ok(!JSON.stringify(d).includes(password))
  await assert.rejects(register(d, address.toUpperCase(), '중복', password))
  const labId = createLab(d, 'GoLab', '학교')
  assert.equal(spaceFor(d, labId).member.role, '대표자')
  delete d.session
  assert.equal(startScreen(d).page, 'signup')
  await assert.rejects(login(d, address, 'wrong'))
  assert.equal(d.session, undefined)
  await login(d, ' ' + address.toUpperCase(), password)
  assert.deepEqual(startScreen(d), { page: 'archive', labId })
})

test('same name labs stay separate and invalid last lab triggers selection', async () => {
  const { data, lab } = await fixture()
  const second = createLab(data, 'GoLab', '다른 학교')
  saveProfile(data, second, { name: '연구자', department: '공학', position: '' })
  assert.equal(spaceFor(data, lab).member.name, '대표')
  assert.deepEqual(startScreen(data), { page: 'archive', labId: second })
  activeUser(data).chooseOnStart = true
  assert.equal(startScreen(data).page, 'select')
  activeUser(data).chooseOnStart = false
  activeUser(data).lastLab = 'removed'
  assert.equal(startScreen(data).page, 'select')
  delete activeUser(data).lastLab
  assert.equal(startScreen(data).page, 'select')
})

test('email invitation is bound to the address and resumes unfinished profile only once', async () => {
  const { data, lab } = await fixture()
  const invite = issueInvite(data, lab, '구성원', 'member@example.test')
  await register(data, 'outsider@example.test', '외부인', password)
  assert.throws(() => acceptInvite(data, { emailId: invite.id }))
  assert.equal(spacesFor(data).length, 0)
  await register(data, 'member@example.test', '연구자', password)
  assert.equal(startScreen(data).page, 'accept')
  assert.equal(pendingInvitation(data).id, invite.id)
  acceptInvite(data, { emailId: invite.id })
  assert.deepEqual(startScreen(data), { page: 'profile', labId: lab })
  assert.throws(() => issueInvite(data, lab, '관리자'))
  assert.throws(() => acceptInvite(data, { emailId: invite.id }))
  saveProfile(data, lab, { name: '연구자', department: '', position: '' })
  assert.equal(startScreen(data).page, 'archive')
})

test('replacement, expiry, duplicate membership and one-use code', async () => {
  const { data, lab } = await fixture()
  const old = issueInvite(data, lab, '구성원')
  const latest = issueInvite(data, lab, '구성원')
  assert.throws(() => acceptInvite(data, { code: latest.code }), /이미 참여/)
  await register(data, 'guest@example.test', '참여자', password)
  assert.throws(() => acceptInvite(data, { code: old.code }))
  const copy = structuredClone(data)
  copy.invites[0].expires = Date.now() - 1
  assert.throws(() => acceptInvite(copy, { code: latest.code }))
  const code = latest.code.slice(0, 4).toLowerCase() + '-' + latest.code.slice(4)
  assert.equal(acceptInvite(data, { code }), lab)
  assert.equal(data.accounts.length, 2)
  await register(data, 'other@example.test', '다른 계정', password)
  assert.throws(() => acceptInvite(data, { code }))
  assert.throws(() => spaceFor(data, lab))
})
