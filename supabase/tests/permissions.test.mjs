import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { as as asUser, createDatabase, id } from './database.mjs'

const labA = id(1), labB = id(2)
const owner = id(11), author = id(12), participant = id(13), outsider = id(14), former = id(15), left = id(16), stranger = id(17)
const projectA = id(21), projectB = id(22), studyA = id(31), studyB = id(32)
const forAll = id(41), forStudy = id(42), forSelf = id(43), internal = id(44), otherLab = id(45)
const everyone = { owner, author, participant, outsider, former, left, stranger }
let db

const as = (user, sql, role) => asUser(db, user, sql, [], role)
const ids = async (user, table = 'archive_items') => (await as(user, `select id from ${table} order by id`)).map(r => r.id)
const fails = (sql, pattern) => assert.rejects(db.query(sql), pattern)
const item = (values) => {
  const row = { lab_id: labA, name: '자료', category: '기타', source: 'upload', visibility: 'private', owner_id: author, ...values }
  const quote = v => v === null ? 'null' : `'${v}'`
  return `insert into archive_items (${Object.keys(row)}) values (${Object.values(row).map(quote)})`
}

before(async () => {
  db = await createDatabase()
  await db.exec(`
    insert into auth.users (id) values ${Object.values(everyone).map(u => `('${u}')`)};
    insert into labs (id, name) values ('${labA}', 'A 연구실'), ('${labB}', 'B 연구실');
    insert into memberships (lab_id, user_id, role, status, name) values
      ('${labA}', '${owner}', 'owner', 'active', '대표자'), ('${labA}', '${author}', 'member', 'active', '등록자'),
      ('${labA}', '${participant}', 'member', 'active', '참여자'), ('${labA}', '${outsider}', 'member', 'active', '비참여자'),
      ('${labA}', '${former}', 'member', 'active', '이전 참여자'), ('${labA}', '${left}', 'member', 'left', '나간 사람'),
      ('${labB}', '${stranger}', 'owner', 'active', '다른 연구실');
    insert into projects (id, lab_id, year, name) values ('${projectA}', '${labA}', 2026, '사업'), ('${projectB}', '${labB}', 2026, '사업');
    insert into studies (id, lab_id, project_id, name) values ('${studyA}', '${labA}', '${projectA}', '연구'), ('${studyB}', '${labB}', '${projectB}', '연구');
    insert into project_members (lab_id, project_id, user_id) values
      ('${labA}', '${projectA}', '${participant}'), ('${labA}', '${projectA}', '${former}'), ('${labA}', '${projectA}', '${left}');
    insert into study_members (lab_id, project_id, study_id, user_id, left_at) values
      ('${labA}', '${projectA}', '${studyA}', '${participant}', null), ('${labA}', '${projectA}', '${studyA}', '${former}', now()),
      ('${labA}', '${projectA}', '${studyA}', '${left}', null);
    ${item({ id: forAll, study_id: studyA, visibility: 'all' })};
    ${item({ id: forStudy, study_id: studyA, visibility: 'participants' })};
    ${item({ id: forSelf, study_id: studyA })};
    ${item({ id: internal, source: 'internal', visibility: 'all', name: '내부 문서' })};
    ${item({ id: otherLab, lab_id: labB, study_id: studyB, visibility: 'all', owner_id: stranger })};
    insert into item_versions (lab_id, item_id, number, storage_key, file_name, mime_type, size, uploaded_by) values
      ('${labA}', '${forStudy}', 1, 'a/1', 'a.pdf', 'application/pdf', 10, '${author}'),
      ('${labA}', '${forSelf}', 1, 'a/2', 'b.pdf', 'application/pdf', 10, '${author}');
    insert into comments (lab_id, item_id, source, author_id, body) values
      ('${labA}', '${forStudy}', 'upload', '${author}', '의견'), ('${labA}', '${forSelf}', 'upload', '${author}', '메모');
    insert into audit_logs (lab_id, actor_id, action) values ('${labA}', '${author}', 'open');`)
})

test('열람 대상에 맞는 사람만 자료를 본다', async () => {
  assert.deepEqual(await ids(author), [forAll, forStudy, forSelf, internal])
  assert.deepEqual(await ids(participant), [forAll, forStudy, internal])
  assert.deepEqual(await ids(outsider), [forAll, internal])
  assert.deepEqual(await ids(owner), [forAll, internal], '대표자도 자동으로 모든 자료를 보지 못한다')
  assert.deepEqual(await ids(former), [forAll, internal], '참여가 끝나면 볼 수 없다')
})

test('다른 연구실과 연구실을 나간 사람은 아무 자료도 보지 못한다', async () => {
  assert.deepEqual(await ids(stranger), [otherLab])
  for (const table of ['archive_items', 'labs', 'projects', 'studies']) assert.deepEqual(await ids(left, table), [], table)
  assert.deepEqual(await ids(stranger, 'labs'), [labB])
  assert.equal((await as(stranger, 'select * from memberships')).length, 1)
  assert.deepEqual(await as(stranger, 'select * from study_members'), [])
})

test('파일 정보와 댓글은 자료를 볼 수 있는 사람에게만 보인다', async () => {
  for (const table of ['item_versions', 'comments']) {
    const count = async user => (await as(user, `select 1 from ${table}`)).length
    assert.deepEqual([await count(author), await count(participant), await count(outsider), await count(stranger)], [2, 1, 0, 0], table)
  }
})

test('로그인하지 않으면 읽을 수 없고, 앱 사용자는 DB에 직접 쓰거나 기록을 볼 수 없다', async () => {
  for (const table of ['labs', 'memberships', 'archive_items', 'comments']) {
    await assert.rejects(as(null, `select * from ${table}`, 'anon'), /permission denied/, table)
  }
  await assert.rejects(as(author, item({})), /permission denied/)
  await assert.rejects(as(author, `update archive_items set visibility = 'all'`), /permission denied/)
  await assert.rejects(as(author, 'delete from archive_items'), /permission denied/)
  await assert.rejects(as(author, `update memberships set role = 'admin'`), /permission denied/)
  await assert.rejects(as(author, 'select * from audit_logs'), /permission denied/)
})

test('모든 테이블에 행 단위 접근 제한이 켜져 있다', async () => {
  const { rows } = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
  assert.deepEqual(rows, [])
})

test('내부 문서에는 제목 외의 내용이 저장되지 않는다', async () => {
  const internalDoc = values => item({ source: 'internal', ...values })
  await fails(internalDoc({ description: '설명' }), /internal_title_only/)
  await fails(internalDoc({ location: '//nas/folder' }), /link_has_address/)
  await fails(internalDoc({ ai_search: true }), /internal_title_only/)
  await fails(`insert into comments (lab_id, item_id, source, author_id, body) values ('${labA}', '${internal}', 'internal', '${author}', 'x')`, /comments_source_check/)
  await fails(`insert into comments (lab_id, item_id, source, author_id, body) values ('${labA}', '${internal}', 'upload', '${author}', 'x')`, /foreign key/)
  await fails(`insert into item_versions (lab_id, item_id, number, storage_key, file_name, mime_type, size, uploaded_by)
    values ('${labA}', '${internal}', 1, 'x', 'x', 'x', 1, '${author}')`, /foreign key/)
})

test('잘못된 연결과 범위를 DB가 막는다', async () => {
  await fails(item({ study_id: studyB }), /foreign key/)
  await fails(item({ visibility: 'participants' }), /common_has_no_participants/)
  await fails(item({ ai_audience: 'all' }), /ai_within_visibility/)
  await fails(item({ source: 'link', location: 'file:///c:/x' }), /link_is_web_address/)
  await fails(`insert into study_members (lab_id, project_id, study_id, user_id) values ('${labA}', '${projectA}', '${studyA}', '${outsider}')`, /foreign key/)
  await fails(`insert into project_members (lab_id, project_id, user_id) values ('${labA}', '${projectA}', '${stranger}')`, /foreign key/)
  await fails(`insert into item_versions (lab_id, item_id, number, storage_key, file_name, mime_type, size, uploaded_by)
    values ('${labA}', '${forAll}', 1, 'big', 'x', 'x', 52428801, '${author}')`, /size/)
})

test('파일 저장소는 비공개이고 50MB로 제한된다', async () => {
  const { rows } = await db.query('select public, file_size_limit from storage.buckets')
  assert.deepEqual(rows, [{ public: false, file_size_limit: 52428800 }])
})
