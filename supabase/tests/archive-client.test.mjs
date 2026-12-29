import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { as, createDatabase, id } from './database.mjs'
import { createArchive, eligibleReviewers, fileLimit } from '../../src/archive.ts'
import { references } from '../../src/meetingRecords.ts'

// 실제 JS 클라이언트가 전송한 RPC 이름·인수와 파일 요청을 로컬 PostgreSQL에 연결한다.
test('두 계정에서 연구를 만들고 파일·댓글·검토·휴지통을 공유한다', async t => {
  const db = await createDatabase()
  t.after(() => db.close())
  const lab = id(1), owner = id(2), reader = id(3), outsider = id(4)
  const local = new Map(), contents = new Map()
  await db.exec(`
    insert into auth.users (id) values ('${owner}'), ('${reader}'), ('${outsider}');
    insert into labs (id, name) values ('${lab}', '연구실');
    insert into memberships (lab_id, user_id, name) values
      ('${lab}', '${owner}', '저자'), ('${lab}', '${reader}', '참여자'), ('${lab}', '${outsider}', '비참여자');`)
  function connect(user) {
    const fetch = async (url, options) => {
      const request = new Request(url, options)
      const path = new URL(request.url).pathname
      if (path.startsWith('/rest/v1/rpc/')) {
        const name = path.split('/').pop()
        const args = await request.json()
        assert.match(name, /^archive_[a-z_]+$/)
        assert.doesNotMatch(JSON.stringify(args), /local-only/)
        const params = Object.keys(args).map((key, i) => {
          assert.match(key, /^[a-z_]+$/)
          return key + ' => $' + (i + 1)
        }).join(',')
        try {
          const result = await as(db, user, 'select ' + name + '(' + params + ') as value', Object.values(args))
          return Response.json(result[0].value)
        } catch (error) {
          if (error.code !== 'P0001') throw error
          return Response.json({ code: error.code, message: error.message }, { status: 400 })
        }
      }
      if (path === '/functions/v1/archive-download') {
        assert.equal(request.method, 'POST')
        const body = await request.json()
        assert.deepEqual(Object.keys(body).sort(), ['itemId', 'labId', 'version'])
        const [{ key }] = await as(db, user, 'select archive_download_key($1,$2,$3) as key',
          [body.labId, body.itemId, body.version])
        if (!key) return new Response(null, { status: 404 })
        return new Response(contents.get(key), { headers: { 'Content-Type': 'application/octet-stream' } })
      }
      const key = path.split('/archive/')[1]
      if (request.method === 'POST') {
        const file = (await request.formData()).get('')
        await as(db, user, "insert into storage.objects values ('archive',$1,$2,$3)",
          [key, user, JSON.stringify({ size: file.size, mimetype: file.type })])
        contents.set(key, file)
        return Response.json({ Key: key })
      }
      if (request.method === 'DELETE') {
        const { prefixes } = await request.json()
        const removed = await as(db, user, 'delete from storage.objects where name=any($1) returning name',
          [prefixes], 'authenticated', 'storage.object.delete_many')
        for (const { name } of removed) contents.delete(name)
        return Response.json(removed)
      }
      assert.fail('인증된 Storage URL로 직접 다운로드하면 안 됩니다.')
    }
    const client = createClient('https://example.test', 'publishable-test', {
      auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
    })
    return createArchive(client, lab, user, {
      getItem: key => local.get(key), setItem: (key, value) => local.set(key, value), removeItem: key => local.delete(key),
    })
  }
  const a = connect(owner), b = connect(reader), c = connect(outsider)
  const studyId = await a.addStudy(2026, '사업', '연구', [reader])
  const file = new File(['sample'], '원본.pdf', { type: 'application/pdf' })
  const draft = { studyId, name: '논문', category: '연구 결과', source: 'upload', file,
    description: '설명', visibility: 'participants', aiSearch: true, aiAudience: 'participants' }
  await a.save(draft)
  const { items: [item], projects, members } = await b.load('연구실')
  assert.equal(item.research, '연구')
  assert.equal(item.type, 'PDF')
  assert.deepEqual(projects, [{ year: 2026, project: '사업', research: ['연구'] }])
  assert.equal((await c.load('연구실')).items.length, 0)
  assert.deepEqual(eligibleReviewers(members, item).map(m => m.userId), [reader])
  assert.equal(references([item], reader, '논문').length, 1)
  assert.equal(references([item], outsider, '논문').length, 0)
  const preview = await b.download(item)
  assert.equal(preview.type, 'application/pdf')
  assert.equal(await preview.text(), 'sample')
  await assert.rejects(c.download(item), /열람 권한/)
  await b.comment(item.id, '의견')
  await a.review(item.id, reader, '', '검토해 주세요')
  assert.equal((await a.load('연구실')).items[0].comments[0].body, '의견')
  assert.equal((await b.load('연구실')).items[0].reviewStatus, 'requested')
  const first = (await b.load('연구실')).items[0].reviews[0]
  await assert.rejects(a.respond(item.id, first.id, 'approved',''), /권한/)
  await assert.rejects(b.respond(item.id, first.id, 'changes',' '), /사유/)
  await b.feedback(item.id,1,'의견 2',2)
  const target = (await a.load('연구실')).items[0].comments.find(row => row.body === '의견 2')
  await a.feedback(item.id,1,'답글',undefined,target.id)
  await a.feedback(item.id,1,'',undefined,undefined,target.id)
  await b.respond(item.id, first.id, 'changes','결과 수정')
  assert.equal((await a.load('연구실')).items[0].reviewStatus,'changes')
  const revision = new File(['new file'], '수정.pdf', {type:'application/pdf'})
  await a.revise(item.id,first.id,revision,'결과 보완')
  await assert.rejects(a.revise(item.id,first.id,revision,'중복'), /수정 요청/)
  await assert.rejects(b.respond(item.id,first.id,'approved',''), /이전 버전/)
  const current = (await b.load('연구실')).items[0]
  assert.deepEqual(current.versions.map(v=>v.version),[2,1])
  assert.equal(current.versions[0].changes,'결과 보완')
  assert.equal(current.comments.find(row=>row.id===target.id).resolved,true)
  assert.equal(current.comments.find(row=>row.parentId).version,1)
  assert.equal(current.reviews[1].response,'결과 수정')
  assert.equal(await (await b.download(current)).text(),'new file')
  assert.equal(await (await b.download(item)).text(),'sample')
  await b.respond(item.id,current.reviews[0].id,'approved','')
  assert.equal((await a.load('연구실')).items[0].reviewStatus,'approved')
  await a.trash(item.id)
  assert.equal((await b.load('연구실')).items.length, 0)
  // 목록을 다시 읽지 않은 화면에 남아 있는 이전 자료 객체도 거부해야 한다.
  await assert.rejects(b.download(item), /열람 권한/)
  await assert.rejects(a.download(item), /열람 권한/)
  await a.restore([item.id])
  assert.equal((await b.load('연구실')).items.length, 1)
  assert.equal(await (await b.download(item)).text(), 'sample')
  await a.trash(item.id)
  await a.purge([item.id])
  await assert.rejects(b.download(item), /열람 권한/)
  assert.equal(contents.size, 0)
  assert.equal((await a.load('연구실')).items.length, 0)

  await assert.rejects(c.save(draft), /참여 중/)
  assert.equal(contents.size, 0, '등록이 거절된 파일은 삭제한다')
  await assert.rejects(a.save({ ...draft, file: { size: fileLimit + 1 } }), /50MB/)
  await a.save({ ...draft, studyId: undefined, visibility: 'all', source: 'nas',
    description: 'local-only', location: 'local-only/폴더' })
  const nas = (await a.load('연구실')).items[0]
  assert.equal(nas.location, 'local-only/폴더')
  assert.equal(nas.aiSearch, false)
  assert.equal((await b.load('연구실')).items[0].location, undefined)
  await a.trash(nas.id)
  await a.purge([nas.id])
  assert.equal(local.size, 0)
})
