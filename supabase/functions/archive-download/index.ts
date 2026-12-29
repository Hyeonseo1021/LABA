import { withSupabase } from '@supabase/server'

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}
const fail = (status: number) => new Response(null, { status, headers })

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) => {
    if (request.method !== 'POST') return fail(405)
    const body = await request.json().catch(() => null)
    const { labId, itemId, version } = body ?? {}
    if (typeof labId !== 'string' || !uuid.test(labId) || typeof itemId !== 'string' || !uuid.test(itemId)
      || !Number.isSafeInteger(version) || version < 1 || version > 2147483647) return fail(400)

    // 권한은 사용자 JWT로 매번 확인한다. 클라이언트에서 보낸 파일 경로는 사용하지 않는다.
    const { data: key, error } = await ctx.supabase.rpc('archive_download_key', {
      target_lab: labId, item: itemId, file_version: version,
    })
    if (error) return fail(503)
    if (!key || typeof key !== 'string') return fail(404)
    const parts = key.split('/')
    if (parts[0] !== labId || !uuid.test(parts[1]) || parts[2] !== itemId) return fail(404)
    if (version === 1 ? parts.length !== 3 : parts.length !== 4 || !uuid.test(parts[3])) return fail(404)

    // 승인된 원본만 스트리밍한다. 서명 URL과 Storage 응답 헤더는 외부로 전달하지 않는다.
    const file = await ctx.supabaseAdmin.storage.from('archive')
      .download(key, { cacheNonce: crypto.randomUUID() }, { cache: 'no-store' }).asStream()
    if (file.error || !file.data) return fail(502)
    return new Response(file.data, {
      headers: { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment' },
    })
  }),
}
