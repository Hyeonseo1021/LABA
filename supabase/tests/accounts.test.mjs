import { before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { as, createDatabase, id } from './database.mjs'

const owner = id(1), guest = id(2), other = id(3), unconfirmed = id(4)
let db
const call = async (user, sql, ...params) => (await as(db, user, `select ${sql} as value`, params))[0]?.value
const createLab = user => call(user, `create_lab('연구실', '대학')`)
const invite = (user, lab, role = 'member') => call(user, 'create_invite($1, $2)', lab, role)
const accept = (user, code) => call(user, 'accept_invite($1)', code)
const member = async (lab, user) => (await db.query('select * from memberships where lab_id = $1 and user_id = $2', [lab, user])).rows[0]

before(async () => { db = await createDatabase() })
beforeEach(async () => {
  await db.exec(`truncate auth.users, labs cascade; insert into auth.users values
    ('${owner}', 'owner@example.test', now(), '{"name":"대표"}'), ('${guest}', 'Guest@example.test', now(), '{"name":"참여자"}'),
    ('${other}', 'other@example.test', now(), '{}'), ('${unconfirmed}', 'new@example.test', null, '{}')`)
})

test('연구실을 만든 사람이 대표자가 되고, 이메일 인증 전에는 만들 수 없다', async () => {
  const lab = await createLab(owner)
  const { role, name, needs_profile } = await member(lab, owner)
  assert.deepEqual({ role, name, needs_profile }, { role: 'owner', name: '대표', needs_profile: false })
  await assert.rejects(createLab(unconfirmed), /이메일 인증/)
  await assert.rejects(call(owner, `create_lab(' ', '대학')`), /확인해 주세요/)
})

test('구성원 코드는 여러 명이 쓸 수 있고, 원문을 저장하거나 유효기간을 늘리지 않는다', async () => {
  const lab = await createLab(owner)
  const code = await invite(owner, lab)
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/)
  const codes = async () => (await db.query('select * from invites')).rows
  const issued = await codes()
  assert.ok(!JSON.stringify(issued).includes(code))
  assert.equal(issued[0].expires_at - issued[0].created_at, 7 * 86400000)
  assert.equal(await accept(guest, ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `), lab)
  const joined = await member(lab, guest)
  assert.deepEqual([joined.role, joined.name, joined.needs_profile], ['member', '참여자', true])
  await assert.rejects(accept(guest, code), /이미 참여/)
  assert.equal(await accept(other, code), lab)
  assert.equal((await member(lab, other)).role, 'member')
  assert.deepEqual(await codes(), issued)
})

test('새 코드를 만들면 이전 코드는 쓸 수 없고, 만료된 코드도 쓸 수 없다', async () => {
  const lab = await createLab(owner)
  const old = await invite(owner, lab)
  const latest = await invite(owner, lab)
  assert.equal(await accept(guest, old), null)
  await db.exec(`update invites set expires_at = now() - interval '1 second'`)
  assert.equal(await accept(guest, latest), null)
})

test('관리자 코드는 인증된 계정이 처음 가입에 성공했을 때만 소진된다', async () => {
  const lab = await createLab(owner)
  const code = await invite(owner, lab, 'admin')
  await assert.rejects(accept(unconfirmed, code), /이메일 인증/)
  await assert.rejects(accept(owner, code), /이미 참여/)
  assert.equal(await accept(guest, code), lab)
  assert.equal((await member(lab, guest)).role, 'admin')
  assert.equal(await accept(other, code), null)
  assert.equal(await member(lab, other), undefined)
})

test('초대 코드를 열 번 틀리면 잠시 막히고 다른 사람은 영향을 받지 않는다', async () => {
  const lab = await createLab(owner)
  const code = await invite(owner, lab)
  for (let i = 0; i < 10; i++) assert.equal(await accept(guest, 'WRONG' + i), null)
  await assert.rejects(accept(guest, code), /15분 뒤/)
  assert.equal(await accept(other, code), lab)
  await db.exec(`update invite_attempts set attempted_at = now() - interval '16 minutes'`)
  assert.equal(await accept(guest, 'WRONG'), null)
})

test('구성원용과 관리자용은 독립적으로 재발급하고 만료한다', async () => {
  const lab = await createLab(owner)
  const firstMember = await invite(owner, lab)
  const firstAdmin = await invite(owner, lab, 'admin')
  const admin = await invite(owner, lab, 'admin')
  assert.equal(await accept(guest, firstAdmin), null)
  assert.equal(await accept(guest, firstMember), lab)
  const nextMember = await invite(owner, lab)
  assert.equal(await accept(other, firstMember), null)
  await assert.rejects(accept(guest, admin), /이미 참여/)
  assert.equal((await member(lab, guest)).role, 'member')
  assert.equal(await accept(other, admin), lab)
  assert.equal((await member(lab, other)).role, 'admin')
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [unconfirmed])
  assert.equal(await accept(unconfirmed, nextMember), lab)
  const expired = await invite(owner, lab, 'admin')
  await db.exec("update invites set expires_at = now() where role = 'admin'")
  assert.equal(await accept(guest, expired), null)
})

test('이메일 초대 함수와 ID 참여 경로를 제거하고 이메일 초대 신규 저장도 차단한다', async () => {
  const lab = await createLab(owner)
  await assert.rejects(call(owner, "create_invite($1, 'member', 'guest@example.test')", lab), /does not exist/)
  await assert.rejects(call(guest, 'accept_invite(null, $1)', id(9)), /does not exist/)
  await assert.rejects(call(guest, 'decline_invite($1)', id(9)), /does not exist/)
  await assert.rejects(call(guest, 'my_invites()'), /does not exist/)
  await assert.rejects(db.query("insert into invites(lab_id, role, email, created_by) values ($1,'member','test@example.test',$2)", [lab, owner]), /invites_code_only/)
})

test('구성원은 초대할 수 없고 관리자는 다른 관리자를 초대할 수 없다', async () => {
  const lab = await createLab(owner)
  await accept(guest, await invite(owner, lab, 'admin'))
  await accept(other, await invite(guest, lab))
  await assert.rejects(invite(guest, lab, 'admin'), /초대할 수 없습니다/)
  await assert.rejects(invite(owner, lab, 'owner'), /초대할 수 없습니다/)
  await assert.rejects(invite(other, lab), /초대할 수 없습니다/)
  await assert.rejects(invite(unconfirmed, lab), /초대할 수 없습니다/)
})

test('프로필은 자기 것만 바뀌고, 연구실을 나간 사람은 다시 초대받아야 한다', async () => {
  const lab = await createLab(owner)
  await accept(guest, await invite(owner, lab, 'admin'))
  await call(guest, `update_my_profile($1, ' 새 이름 ', '공학', '')`, lab)
  assert.deepEqual([(await member(lab, guest)).name, (await member(lab, owner)).name], ['새 이름', '대표'])
  await assert.rejects(call(other, `update_my_profile($1, 'x', '', '')`, lab), /참여한 연구실/)
  await db.query(`update memberships set status = 'left' where user_id = $1`, [guest])
  await assert.rejects(call(guest, `update_my_profile($1, 'x', '', '')`, lab), /참여한 연구실/)
  await accept(guest, await invite(owner, lab))
  const back = await member(lab, guest)
  assert.deepEqual([back.role, back.status], ['member', 'active'])
})

test('앱 사용자는 초대 테이블과 내부 함수에 직접 접근할 수 없다', async () => {
  for (const sql of ['select * from invites', 'select * from invite_attempts', 'select private.my_email()',
    `select private.add_member('${id(9)}', 'owner')`]) await assert.rejects(as(db, owner, sql), /permission denied/, sql)
  await assert.rejects(as(db, null, "select accept_invite('ABCD2345')", [], 'anon'), /permission denied/)
  await assert.rejects(as(db, null, `select create_lab('a', 'b')`, [], 'anon'), /permission denied/)
})
