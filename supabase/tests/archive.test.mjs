import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { as, createDatabase, id } from './database.mjs'

const lab = id(1), other = id(2), author = id(3), member = id(4), outsider = id(5), stranger = id(6)
let db, study
const run = (user, sql, params) => as(db, user, sql, params)
const read = async user => (await run(user, 'select archive_workspace($1) as data', [lab]))[0].data
const create = (user, item, values = {}) => {
  const args = { lab, item, study, title: '논문', category: '기타', kind: 'link', address: 'https://example.org',
    description: null, visibility: 'participants', ai: true, audience: 'participants', original: null, ...values }
  return run(user, 'select archive_add_item($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', Object.values(args))
}
const comment = (user, item) => run(user, 'select archive_comment($1,$2,$3)', [lab, item, '의견'])
const review = (user, item, reviewer) => run(user, 'select archive_review($1,$2,$3,$4,$5)', [lab, item, reviewer, '2027-01-01', '확인'])
const trash = async (user, items, op) =>
  (await run(user, 'select archive_trash($1,$2,$3) as keys', [lab, items, op]))[0].keys
const path = item => [lab, author, item].join('/')
const upload = (user, key, size = 42) => run(user,
  "insert into storage.objects values ('archive',$1,$2,$3)", [key, user, JSON.stringify({ size, mimetype: 'image/png' })])
const remove = (user, key) => as(db, user, 'delete from storage.objects where name = $1 returning name',
  [key], 'authenticated', 'storage.object.delete_many')
const downloadKey = async (user, item, version = 1) =>
  (await run(user, 'select archive_download_key($1,$2,$3) as key', [lab, item, version]))[0].key
const files = async user => (await run(user, 'select name from storage.objects')).map(x => x.name)

before(async () => {
  db = await createDatabase()
  await db.exec(`
    insert into auth.users(id) values ('${author}'),('${member}'),('${outsider}'),('${stranger}');
    insert into labs(id,name) values ('${lab}','A'),('${other}','B');
    insert into memberships(lab_id,user_id,name) values
      ('${lab}','${author}','저자'),('${lab}','${member}','참여자'),
      ('${lab}','${outsider}','비참여자'),('${other}','${stranger}','외부인');`)
  study = (await run(author, "select archive_add_study($1,2026,'사업','연구',$2) as id", [lab, [member]]))[0].id
})
after(async () => { await db?.close() })

test('활성 소속, 참여자와 중복 연구를 확인한다', async () => {
  assert.equal(await read(stranger), null)
  await assert.rejects(as(db, null, 'select archive_workspace($1)', [lab], 'anon'), /permission denied/)
  const workspace = await read(author)
  assert.deepEqual(workspace.studies[0].participants.sort(), [author, member])
  assert.equal(workspace.members.length, 3)
  await assert.rejects(run(author, "select archive_add_study($1,2026,'사업','연구',$2)", [lab, [outsider]]), /같은 이름/)
  await assert.rejects(run(author, "select archive_add_study($1,2026,'사업','두번째',$2)", [lab, [stranger]]), /참여자/)
  await assert.rejects(create(outsider, id(20)), /참여 중/)
  await assert.rejects(create(stranger, id(20)), /소속/)
  await assert.rejects(create(author, id(20), { lab: other }), /소속/)
})

test('연구 자료의 댓글·검토·복구·영구 삭제 권한과 일괄 변경을 검증한다', async () => {
  const key = id(21)
  await create(author, key)
  await comment(member, key)
  await assert.rejects(comment(outsider, key), /댓글/)
  await assert.rejects(review(author, key, outsider), /열람/)
  await assert.rejects(review(member, key, author), /열람/)
  await review(author, key, member)
  const row = (await read(member)).items[0]
  assert.equal(row.comments[0].author, '참여자')
  assert.equal(row.reviewerId, member)
  assert.equal((await read(outsider)).items.length, 0)
  await assert.rejects(trash(member, [key], 'trash'), /권한/)
  await assert.rejects(trash(author, [key, id(999)], 'trash'), /권한/)
  assert.equal((await read(author)).items[0].deletedAt, undefined)
  await trash(author, [key], 'trash')
  assert.equal((await read(member)).items.length, 0)
  await assert.rejects(comment(author, key), /댓글/)
  await trash(author, [key], 'restore')
  assert.equal((await read(member)).items[0].comments.length, 1)
  await trash(author, [key], 'trash')
  await trash(author, [key], 'prepare')
  await trash(author, [key], 'finish')
  assert.equal((await read(author)).items.length, 0)
})

test('공통 자료는 연구 참여 범위를 허용하지 않고 내부 문서는 내용과 댓글을 받지 않는다', async () => {
  const item = id(22)
  await assert.rejects(create(author, item, { study: null }), /범위/)
  await assert.rejects(create(author, item, { address: 'file:///C:/test' }), /링크/)
  await assert.rejects(create(author, item, { visibility: 'private', audience: 'all' }), /범위/)
  const meta = { study: null, kind: 'internal', visibility: 'all', address: null, ai: false, audience: 'private' }
  await assert.rejects(create(author, item, { ...meta, description: 'NAS 경로' }), /내부 문서/)
  await create(author, item, meta)
  assert.equal((await read(outsider)).items[0].source, 'internal')
  await assert.rejects(comment(author, item), /댓글/)
  await assert.rejects(review(author, item, member), /열람/)
})

test('다른 사용자·연구실 경로로 업로드할 수 없고, 미등록 파일은 정리할 수 있다', async () => {
  const key = path(id(23))
  await assert.rejects(upload(member, key), /row-level/)
  await assert.rejects(upload(stranger, [lab, stranger, id(23)].join('/')), /row-level/)
  await upload(author, key)
  assert.deepEqual(await files(member), [])
  assert.equal((await remove(member, key)).length, 0)
  assert.equal((await remove(author, key)).length, 1)
})

test('Storage 원본과 소유자를 확인하고 파일 삭제가 끝나야 DB를 비운다', async () => {
  const item = id(24), key = path(item)
  const meta = { kind: 'upload', address: null, original: '한글.png' }
  await assert.rejects(create(author, item, meta), /파일/)
  await upload(author, key, 52428801)
  await assert.rejects(create(author, item, meta), /용량/)
  await remove(author, key)
  await upload(author, key)
  await create(author, item, meta)
  assert.deepEqual(await files(member), [])
  assert.deepEqual(await files(author), [])
  assert.equal(await downloadKey(member, item), key)
  assert.equal(await downloadKey(author, item), key)
  assert.equal(await downloadKey(outsider, item), null)
  assert.equal(await downloadKey(stranger, item), null)
  assert.equal(await downloadKey(member, item, 2), null)
  await assert.rejects(as(db, null, 'select archive_download_key($1,$2,1)', [lab, item], 'anon'), /permission denied/)
  assert.deepEqual(await files(outsider), [])
  assert.deepEqual(await files(stranger), [])
  const row = (await read(member)).items.find(i => i.id === item)
  assert.equal(row.fileName, '한글.png')
  assert.equal(row.size, 42)
  assert.equal(row.storageKey, key)
  assert.deepEqual(await remove(author, key), [])
  await trash(author, [item], 'trash')
  assert.deepEqual(await files(member), [])
  assert.equal(await downloadKey(member, item), null)
  assert.equal(await downloadKey(author, item), null)
  await trash(author, [item], 'restore')
  assert.equal(await downloadKey(member, item), key)
  await trash(author, [item], 'trash')
  await assert.rejects(trash(author, [item], 'finish'), /권한/)
  assert.deepEqual(await trash(author, [item], 'prepare'), [key])
  assert.equal(await downloadKey(author, item), null)
  assert.deepEqual(await files(author), [])
  await assert.rejects(trash(author, [item], 'restore'), /권한/)
  await assert.rejects(trash(author, [item], 'finish'), /파일 삭제/)
  assert.deepEqual(await trash(author, [item], 'prepare'), [key])
  assert.equal((await remove(author, key)).length, 1)
  await trash(author, [item], 'finish')
  assert.deepEqual(await files(author), [])
  assert.equal((await read(author)).items.some(i => i.id === item), false)
})

test('연구 이동은 등록자만 할 수 있고 원래 위치·대상 참여와 만료일을 검증한다', async () => {
  const file=id(73), key=path(file)
  await upload(author,key)
  await create(author,file,{kind:'upload',address:null,original:'실험.pdf'})
  const [{dest}]=await run(author,"select archive_add_study($1,2026,'다른 사업','연구',$2) as dest",[lab,[outsider]])
  const move=(who,from,to)=>run(who,'select archive_move($1,$2,$3,$4)',[lab,file,from,to])
  await assert.rejects(move(member,study,dest),/참여|권한/)
  await assert.rejects(move(author,study,null),/공통/)
  await move(author,study,dest)
  assert.equal(await downloadKey(member,file),null)
  assert.equal(await downloadKey(outsider,file),key)
  await assert.rejects(move(author,study,dest),/위치/)
  await move(author,dest,study)
  assert.equal(await downloadKey(member,file),key)
  await trash(author,[file],'trash')
  const row=(await read(author)).items.find(i=>i.id===file)
  assert.equal(Date.parse(row.expiresAt)-Date.parse(row.deletedAt),30*86400000)
  await assert.rejects(trash(author,[file],'expire'),/상태/)
  await db.query("update archive_items set expires_at=now()-interval '1 day' where id=$1",[file])
  await assert.rejects(trash(author,[file],'restore'),/상태/)
  assert.deepEqual(await trash(author,[file],'expire'),[key])
  await remove(author,key)
  await trash(author,[file],'finish')
})
