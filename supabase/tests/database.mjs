import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

export const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

// Supabase가 미리 만들어 두는 역할, 스키마, 기본 권한을 흉내 낸다.
const platform = `
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  grant usage on schema storage to authenticated;
  create function storage.allow_only_operation(expected text) returns boolean language sql stable as
    $$ select current_setting('test.storage_operation', true) = expected $$;
  create table storage.objects (bucket_id text not null, name text not null, owner_id text, metadata jsonb,
    primary key (bucket_id, name));
  alter table storage.objects enable row level security;
  grant select, insert, delete on storage.objects to authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);`

// 실제 마이그레이션을 메모리 안의 PostgreSQL에 적용한다. 인터넷이나 계정이 필요 없다.
export async function createDatabase() {
  const db = new PGlite()
  await db.exec(platform)
  const folder = new URL('../migrations/', import.meta.url)
  for (const file of (await readdir(folder)).sort()) await db.exec(await readFile(new URL(file, folder), 'utf8'))
  return db
}

// 로그인한 사용자로 실행한다.
export async function as(db, user, sql, params = [], role = 'authenticated', operation = '') {
  return db.transaction(async tx => {
    await tx.query(`select set_config('test.storage_operation', $1, true)`, [operation])
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
    await tx.exec(`set local role ${role}`)
    return (await tx.query(sql, params)).rows
  })
}
