// API를 실제 인증 코드와 함께 실행하고, Supabase로 나가는 요청만 가짜로 바꾼다.
import { afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'

const lab = '00000000-0000-4000-8000-000000000001'
const user = '00000000-0000-4000-8000-000000000011'
const base = 'https://example.test'
const realFetch = globalThis.fetch
let api, token, forged, calls = []

const sign = key => new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'ES256', kid: 'test' })
  .setSubject(user).setAudience('authenticated').setIssuer(base + '/auth/v1').setIssuedAt().setExpirationTime('5m').sign(key)

before(async () => {
  const pair = await generateKeyPair('ES256', { extractable: true })
  const jwk = { ...await exportJWK(pair.publicKey), kid: 'test', alg: 'ES256', use: 'sig' }
  Object.assign(process.env, {
    SUPABASE_URL: base, SUPABASE_JWKS: JSON.stringify({ keys: [jwk] }),
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_test"}', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_test"}',
  })
  token = await sign(pair.privateKey)
  forged = await sign((await generateKeyPair('ES256')).privateKey)
  api = (await import('../functions/api/index.ts')).default
})
afterEach(() => { globalThis.fetch = realFetch; calls = [] })

function database(tables, status = 200) {
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    calls.push({ url, headers: request.headers, body: request.method === 'POST' ? await request.json() : null })
    return Response.json(tables[url.pathname.split('/').pop()], { status, headers: { 'content-range': '0-0/1' } })
  }
}
const get = (path, auth = token) => api.fetch(new Request(base + '/api' + path, { headers: auth ? { authorization: 'Bearer ' + auth } : {} }))

test('토큰이 없거나 위조되면 DB를 조회하지 않고 거절한다', async () => {
  database({})
  assert.equal((await get('/labs', null)).status, 401)
  assert.equal((await get('/labs', forged)).status, 401)
  assert.equal(calls.length, 0)
})

test('비밀 키가 아니라 사용자의 토큰으로 DB를 조회한다', async () => {
  database({ labs: [{ id: lab, name: 'A 연구실', institution: '' }] })
  const response = await get('/labs')
  assert.equal(response.status, 200)
  assert.equal((await response.json())[0].id, lab)
  assert.equal(calls[0].headers.get('authorization'), 'Bearer ' + token)
  assert.equal(calls[0].headers.get('apikey'), 'sb_publishable_test')
})

test('볼 수 없는 연구실은 404로 답하고 자료를 조회하지 않는다', async () => {
  database({ labs: [] })
  assert.equal((await get(`/labs/${lab}/items`)).status, 404)
  assert.equal((await get('/labs/not-an-id/items')).status, 404)
  assert.ok(calls.every(call => call.url.pathname.endsWith('/labs')))
})

test('자료 목록은 연구실과 휴지통 조건을 붙여 페이지로 나눈다', async () => {
  database({ labs: [{ id: lab }], archive_items: [{ id: user, name: '자료' }] })
  const response = await get(`/labs/${lab}/items?page=2`)
  assert.deepEqual(await response.json(), { items: [{ id: user, name: '자료' }], total: 1, page: 2, pageSize: 50 })
  const query = calls.at(-1).url.searchParams
  assert.equal(query.get('lab_id'), 'eq.' + lab)
  assert.equal(query.get('deleted_at'), 'is.null')
  assert.equal(query.get('offset'), '50')
  assert.equal((await get(`/labs/${lab}/items?page=0`)).status, 400)
  assert.equal((await get(`/labs/${lab}/items?studyId=x`)).status, 400)
})

test('DB 오류의 자세한 내용은 앱에 보내지 않는다', async t => {
  t.mock.method(console, 'error', () => {})
  database({ labs: { message: 'secret detail', code: 'XX000' } }, 400)
  const response = await get('/labs')
  assert.equal(response.status, 500)
  assert.doesNotMatch(await response.text(), /secret detail/)
})

test('시작 정보와 쓰기 요청은 DB 함수로 전달하고, 안내 문구만 그대로 돌려준다', async () => {
  const send = (method, path, body) => api.fetch(new Request(base + '/api' + path, {
    method, headers: { authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) }))
  database({ labs: [{ id: lab }] })
  assert.deepEqual(await (await get('/me')).json(), { id: user, labs: [{ id: lab }], invites: [] })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url.pathname, '/rest/v1/labs')
  database({ create_lab: lab })
  assert.deepEqual(await (await send('POST', '/labs', { name: 'A', institution: 'B' })).json(), { labId: lab })
  database({ accept_invite: null })
  assert.equal((await send('POST', '/invites/accept', { code: 'X' })).status, 400)
  assert.equal((await send('POST', '/invites/accept', {})).status, 400)
  database({ create_lab: { code: 'P0001', message: '확인해 주세요.' } }, 400)
  const response = await send('POST', '/labs', { name: 1 })
  assert.equal(response.status, 400)
  assert.deepEqual(await (await send('POST', '/labs', {})).json(), { message: '확인해 주세요.' })
})

test('초대 API는 권한과 코드만 전송하고 이메일 등록이나 ID로 참여하는 요청을 거절한다', async () => {
  const send = (path, body) => api.fetch(new Request(base + '/api' + path, {
    method: 'POST', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify(body),
  }))
  database({ labs: [{ id: lab }], create_invite: 'ABCD2345', accept_invite: lab })
  const path = `/labs/${lab}/invites`
  for (const role of ['admin', 'member']) {
    const result = await send(path, { role })
    assert.equal(result.status, 201)
    assert.equal(result.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await result.json(), { code: 'ABCD2345' })
    assert.deepEqual(calls.at(-1).body, { target_lab: lab, new_role: role })
  }
  const result = await send('/invites/accept', { code: 'ABCD-2345' })
  assert.deepEqual(await result.json(), { labId: lab })
  assert.deepEqual(calls.at(-1).body, { invite_code: 'ABCD-2345' })
  calls = []
  assert.equal((await send(path, { role: 'member', email: 'guest@example.test' })).status, 400)
  assert.equal((await send(path, { role: 'owner' })).status, 400)
  assert.equal((await send('/invites/accept', { id: user })).status, 400)
  assert.equal((await send('/invites/accept', { id: user, code: 'ABCD-2345' })).status, 400)
  assert.ok(calls.every(call => !call.url.pathname.includes('/rpc/')))
})

test('원본 스트림은 매번 사용자 권한을 확인하고 DB가 승인한 파일만 제공한다', async () => {
  const handler = (await import('../functions/archive-download/index.ts')).default
  const item = '00000000-0000-4000-8000-000000000021'
  const key = [lab, user, item].join('/')
  const payload = { labId: lab, itemId: item, version: 1 }
  const send = (data, auth = token) => handler.fetch(new Request(base + '/archive-download', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + auth },
    body: JSON.stringify(data),
  }))
  const checks = [], files = []
  let allowed = key
  globalThis.fetch = async (url, init) => {
    const req = new Request(url, init)
    const endpoint = new URL(req.url)
    if (endpoint.pathname === '/rest/v1/rpc/archive_download_key') {
      checks.push({ auth: req.headers.get('authorization'), body: await req.json() })
      return Response.json(allowed)
    }
    files.push({ url: endpoint, key: req.headers.get('apikey') })
    return new Response('test file')
  }
  assert.equal((await send(payload, forged)).status, 401)
  assert.equal((await send({ ...payload, version: -1 })).status, 400)
  assert.equal(checks.length, 0)
  const first = await send({ ...payload, storageKey: 'untrusted' })
  assert.equal(first.status, 200)
  assert.match(first.headers.get('cache-control'), /no-store/)
  assert.equal(first.headers.get('cdn-cache-control'), 'no-store')
  assert.equal(first.headers.get('content-type'), 'application/octet-stream')
  assert.equal(await first.text(), 'test file')
  assert.deepEqual(checks[0], { auth: 'Bearer ' + token, body: { target_lab: lab, item, file_version: 1 } })
  assert.equal(files[0].url.pathname, '/storage/v1/object/archive/' + key)
  assert.equal(files[0].key, 'sb_secret_test')
  allowed = null
  assert.equal((await send(payload)).status, 404)
  allowed = [item, user, lab].join('/')
  assert.equal((await send(payload)).status, 404)
  assert.equal(files.length, 1)
  allowed = key
  assert.equal(await (await send(payload)).text(), 'test file')
  assert.equal(checks.length, 4)
  const revision = '00000000-0000-4000-8000-000000000101'
  allowed = key + '/' + revision
  assert.equal((await send(payload)).status,404)
  assert.equal((await send({...payload,version:2})).status,200)
  assert.equal(files[2].url.pathname, '/storage/v1/object/archive/'+allowed)
  allowed = key
  assert.equal((await send({...payload,version:2})).status,404)
  assert.notEqual(files[0].url.searchParams.get('cacheNonce'), files[1].url.searchParams.get('cacheNonce'))
})
