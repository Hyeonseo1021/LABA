import { test } from 'node:test'
import assert from 'node:assert/strict'
import { as, createDatabase, id } from './database.mjs'

test('빈 사업에서 연구를 추가하고 담당자, 중복 이름, 참여 종료와 재참여를 검사한다', async (t) => {
  const db = await createDatabase()
  t.after(() => db.close())
  const [lab, owner, lead, member, other] = [1, 2, 3, 4, 5].map(id)
  await db.exec(`
    insert into auth.users(id) values ('${owner}'),('${lead}'),('${member}'),('${other}');
    insert into labs(id,name) values ('${lab}','실험실');
    insert into memberships(lab_id,user_id,role,name) values
      ('${lab}','${owner}','owner','대표'),('${lab}','${lead}','member','책임'),
      ('${lab}','${member}','member','담당'),('${lab}','${other}','member','비참여');`)
  const run = async (user, call, params = []) =>
    (await as(db, user, 'select archive_' + call + ' as result', [lab, ...params]))[0].result
  const load = (user) => run(user, 'workspace($1)')
  const project = (user, pid, people, title = '사업') =>
    run(user, "save_project($1,$2,$3,2027,'2027-01-01','2027-11-20','planned',$4,$5)", [pid, title, lead, people])
  const p = await project(owner, null, [owner, member])
  const empty = await load(lead)
  assert.equal(empty.folders[0].status, 'planned')
  assert.equal(empty.studies.length, 0)
  await assert.rejects(project(member, p, []), /권한/)
  await assert.rejects(project(owner, null, []), /동일한 이름/)
  const study = (user, sid, people, title = '연구', pid = p) =>
    run(user, "save_study($1,$2,$3,$4,null,null,'active',$5,$6)", [pid, sid, title, member, people])
  await assert.rejects(study(other, null, [lead]), /멤버/)
  await assert.rejects(study(lead, null, [other]), /멤버/)
  await assert.rejects(run(other, "add_study($1,2027,'사업','침입',$2)", [[other]]), /멤버/)
  const s = await study(lead, null, [lead])
  await assert.rejects(study(lead, null, []), /같은 이름/)
  const p2 = await project(owner, null, [member], '둘')
  await study(lead, null, [], '연구', p2)
  await assert.rejects(project(lead, p, []), /연구에서 먼저/)
  await assert.rejects(study(other, s, []), /권한/)
  const file = id(20)
  await run(
    member,
    "add_item($1,$2,$3,'논문','기타','link','https://example.org',null,'participants',true,'participants',null)",
    [file, s]
  )
  await run(member, 'review($1,$2,$3,null,null)', [file, lead])
  assert.equal((await load(lead)).items.length, 1)
  await study(member, s, [], '새 이름')
  assert.equal((await load(lead)).items.length, 0)
  const changed = await load(member)
  assert.equal(changed.studies.find((x) => x.id === s).research, '새 이름')
  assert.equal(changed.items[0].studyId, s)
  assert.equal(changed.items[0].reviewerId, undefined)
  assert.equal(changed.items[0].reviews[0].status, 'cancelled')
  await study(member, s, [lead, owner])
  assert.equal((await load(lead)).items.length, 1)

  // 연구실 탈퇴 시에는 보류 중인 요청만 해제하고 이전 검토 기록을 남긴다.
  await run(member, 'review($1,$2,$3,null,null)', [file, lead])
  await db.query("update memberships set status='left' where lab_id=$1 and user_id=$2", [lab, lead])
  const released = (await load(member)).items[0]
  assert.equal(released.reviewerId, undefined)
  assert.deepEqual(released.reviews.map((r) => r.status), ['cancelled', 'cancelled'])
  await assert.rejects(run(member, 'review($1,$2,$3,null,null)', [file, lead]), /검토자/)
  await run(member, 'review($1,$2,$3,null,null)', [file, owner])
  assert.equal((await load(owner)).items[0].reviews[0].status, 'requested')
})
