import { withSupabase } from '@supabase/server'
import { app } from './app.ts'

// 로그인한 사용자만 통과한다. ctx.supabase로 조회하면 DB의 열람 정책이 그대로 적용된다.
export default {
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) =>
    app.fetch(request, { db: ctx.supabase, userId: ctx.userClaims!.id })),
}
