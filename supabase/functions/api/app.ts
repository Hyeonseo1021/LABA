import { Hono } from 'hono'
import type { Context } from 'hono'
import type { SupabaseClient } from '@supabase/supabase-js'

export type Bindings = { db: SupabaseClient; userId: string }

const PAGE_SIZE = 50
const itemFields = 'id, name, category, source, location, description, visibility, ' +
  'studyId:study_id, aiSearch:ai_search, aiAudience:ai_audience, ownerId:owner_id, ' +
  'createdAt:created_at, updatedAt:updated_at'
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

class UserError extends Error {}

// DB 함수가 사용자에게 보여 주려고 보낸 오류(P0001)만 앱에 전달한다.
function check(error: { code?: string; message: string } | null) {
  if (error?.code === 'P0001') throw new UserError(error.message)
  if (error) throw new Error(error.message)
}

export const app = new Hono<{ Bindings: Bindings }>().basePath('/api')

app.notFound(c => c.json({ message: '찾을 수 없습니다.' }, 404))
app.onError((error, c) => {
  if (error instanceof UserError) return c.json({ message: error.message }, 400)
  console.error(error)
  return c.json({ message: '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' }, 500)
})

// 볼 수 없는 연구실과 없는 연구실을 구분하지 않고 404로 답한다.
app.use('/labs/:labId/*', async (c, next) => {
  const id = c.req.param('labId')
  if (!uuid.test(id)) return c.notFound()
  const { data, error } = await c.env.db.from('labs').select('id').eq('id', id).maybeSingle()
  check(error)
  if (!data) return c.notFound()
  await next()
})

async function input(c: Context, ...fields: string[]) {
  const body: unknown = await c.req.json().catch(() => null)
  const values = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  return fields.map(field => {
    const value = values[field] ?? ''
    if (typeof value !== 'string' || value.length > 1000) throw new UserError('입력한 내용을 확인해 주세요.')
    return value
  })
}

app.get('/me', async c => {
  const { data, error } = await c.env.db.from('labs').select('id, name, institution, members:memberships(' +
    'userId:user_id, role, name, department, position, needsProfile:needs_profile)')
    .eq('members.status', 'active').order('created_at').order('joined_at', { referencedTable: 'members' })
  check(error)
  // 0.2.11 이하의 앱도 로그인할 수 있도록 항상 빈 목록을 보낸다.
  return c.json({ id: c.env.userId, labs: data, invites: [] })
})

app.post('/labs', async c => {
  const [name, institution] = await input(c, 'name', 'institution')
  const { data, error } = await c.env.db.rpc('create_lab', { lab_name: name, lab_institution: institution })
  check(error)
  return c.json({ labId: data }, 201)
})

app.put('/labs/:labId/profile', async c => {
  const [name, department, position] = await input(c, 'name', 'department', 'position')
  const { error } = await c.env.db.rpc('update_my_profile', {
    target_lab: c.req.param('labId'), new_name: name, new_department: department, new_position: position,
  })
  check(error)
  return c.body(null, 204)
})

app.post('/labs/:labId/invites', async c => {
  const [role, email] = await input(c, 'role', 'email')
  if (email) throw new UserError('이메일 초대는 종료되었습니다. 초대 코드를 만들어 주세요.')
  if (role !== 'admin' && role !== 'member') throw new UserError('초대 권한을 확인해 주세요.')
  const { data, error } = await c.env.db.rpc('create_invite', {
    target_lab: c.req.param('labId'), new_role: role,
  })
  check(error)
  c.header('Cache-Control', 'no-store')
  return c.json({ code: data }, 201)
})

app.post('/invites/accept', async c => {
  const [code, id] = await input(c, 'code', 'id')
  if (id || !code.trim()) throw new UserError('초대 코드를 입력해 주세요.')
  const { data, error } = await c.env.db.rpc('accept_invite', { invite_code: code })
  check(error)
  if (!data) throw new UserError('유효한 초대를 찾을 수 없습니다. 새 초대를 요청해 주세요.')
  return c.json({ labId: data })
})

app.get('/labs', async c => {
  const { data, error } = await c.env.db.from('labs').select('id, name, institution').order('name')
  check(error)
  return c.json(data)
})

app.get('/labs/:labId/projects', async c => {
  const { data, error } = await c.env.db.from('projects')
    .select('id, year, name, status, startsOn:starts_on, endsOn:ends_on, leadUserId:lead_user_id, ' +
      'studies(id, name, progress, dueOn:due_on, leadUserId:lead_user_id)')
    .eq('lab_id', c.req.param('labId')).order('year', { ascending: false }).order('name')
  check(error)
  return c.json(data)
})

app.get('/labs/:labId/items', async c => {
  const page = Number(c.req.query('page') ?? 1)
  const study = c.req.query('studyId')
  if (!Number.isInteger(page) || page < 1 || page > 100000) return c.json({ message: '페이지 번호를 확인해 주세요.' }, 400)
  if (study && !uuid.test(study)) return c.json({ message: '연구를 확인해 주세요.' }, 400)
  let query = c.env.db.from('archive_items').select(itemFields, { count: 'exact' })
    .eq('lab_id', c.req.param('labId')).is('deleted_at', null)
  if (study) query = query.eq('study_id', study)
  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query
    .order('created_at', { ascending: false }).order('id').range(from, from + PAGE_SIZE - 1)
  // 마지막 페이지를 넘긴 요청은 빈 목록으로 답한다.
  if (error?.code === 'PGRST103') return c.json({ items: [], total: count ?? 0, page, pageSize: PAGE_SIZE })
  check(error)
  return c.json({ items: data, total: count, page, pageSize: PAGE_SIZE })
})

app.get('/labs/:labId/items/:itemId', async c => {
  const id = c.req.param('itemId')
  if (!uuid.test(id)) return c.notFound()
  const { data, error } = await c.env.db.from('archive_items').select(itemFields)
    .eq('lab_id', c.req.param('labId')).eq('id', id).is('deleted_at', null).maybeSingle()
  check(error)
  return data ? c.json(data) : c.notFound()
})
