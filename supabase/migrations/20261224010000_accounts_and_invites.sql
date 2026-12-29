-- 2단계: 연구실 만들기, 초대, 프로필.
-- 앱 사용자에게 테이블 쓰기 권한은 주지 않는다. 아래 함수가 규칙을 검사한 뒤 한 번에 저장한다.
-- 사용자에게 보여 줄 오류는 errcode P0001로 보낸다. API는 이 메시지만 앱에 전달한다.

alter table public.memberships add column needs_profile boolean not null default true;
alter table public.labs add constraint labs_name_length check (char_length(name) <= 60);

-- 코드 원문은 저장하지 않는다. 이메일 초대와 코드 초대 중 하나만 채운다.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs (id),
  role public.member_role not null check (role <> 'owner'),
  email text check (email = lower(btrim(email)) and char_length(email) <= 254),
  code_hash text unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  check (num_nonnulls(email, code_hash) = 1),
  unique (lab_id, email),
  foreign key (lab_id, created_by) references public.memberships (lab_id, user_id)
);
create unique index invites_one_code on public.invites (lab_id) where code_hash is not null;
create index invites_email on public.invites (email);

create table public.invite_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index invite_attempts_user on public.invite_attempts (user_id, attempted_at);

alter table public.invites enable row level security;
alter table public.invite_attempts enable row level security;
revoke all on public.invites, public.invite_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.invites, public.invite_attempts to service_role;

create function private.hash_code(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(upper(regexp_replace(code, '[\s-]', '', 'g')), 'UTF8')), 'hex')
$$;

-- 이메일 인증을 마친 현재 사용자의 주소
create function private.my_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

create function private.add_member(target_lab uuid, new_role public.member_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  display_name text;
begin
  select left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'name'), ''), '이름 없음'), 40)
    into display_name from auth.users u where u.id = me;
  insert into public.memberships as m (lab_id, user_id, role, name, needs_profile)
  values (target_lab, me, new_role, display_name, new_role <> 'owner')
  on conflict (lab_id, user_id) do update
    set role = excluded.role, status = 'active', needs_profile = true, joined_at = now()
    where m.status = 'left';
  if not found then raise exception '이미 참여 중인 연구실입니다.'; end if;
  insert into public.audit_logs (lab_id, actor_id, action) values (target_lab, me, 'member.join');
end $$;

create function public.create_lab(lab_name text, lab_institution text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_lab uuid;
begin
  if private.my_email() is null then raise exception '이메일 인증을 먼저 완료해 주세요.'; end if;
  if char_length(btrim(coalesce(lab_name, ''))) not between 1 and 60
    or char_length(btrim(coalesce(lab_institution, ''))) not between 1 and 80 then
    raise exception '연구실 이름과 소속 기관을 확인해 주세요.';
  end if;
  insert into public.labs (name, institution) values (btrim(lab_name), btrim(lab_institution)) returning id into new_lab;
  perform private.add_member(new_lab, 'owner');
  return new_lab;
end $$;

create function public.update_my_profile(target_lab uuid, new_name text, new_department text, new_position text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if char_length(btrim(coalesce(new_name, ''))) not between 1 and 40 then raise exception '표시 이름을 40자 안으로 입력해 주세요.'; end if;
  if char_length(coalesce(new_department, '')) > 80 or char_length(coalesce(new_position, '')) > 40 then
    raise exception '소속과 직위의 길이를 확인해 주세요.';
  end if;
  update public.memberships set name = btrim(new_name), department = btrim(coalesce(new_department, '')),
    position = btrim(coalesce(new_position, '')), needs_profile = false
  where lab_id = target_lab and user_id = (select auth.uid()) and status = 'active';
  if not found then raise exception '이 계정으로 참여한 연구실을 선택해 주세요.'; end if;
end $$;

-- 이메일을 주면 그 주소로 가입한 사람만 받을 수 있는 초대를, 주지 않으면 1회용 코드를 만든다.
create function public.create_invite(target_lab uuid, new_role public.member_role, invite_email text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  my_role public.member_role;
  address text := lower(btrim(invite_email));
  random bytea := uuid_send(gen_random_uuid());
  code text := '';
  spot int;
begin
  select m.role into my_role from public.memberships m where m.lab_id = target_lab and m.user_id = me and m.status = 'active';
  if my_role is null or my_role = 'member' or new_role is null or new_role = 'owner' or (new_role = 'admin' and my_role <> 'owner') then
    raise exception '이 권한으로 구성원을 초대할 수 없습니다.';
  end if;
  insert into public.audit_logs (lab_id, actor_id, action) values (target_lab, me, 'invite.create');
  if invite_email is not null then
    if address !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(address) > 254 then raise exception '초대할 이메일을 확인해 주세요.'; end if;
    if exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id
      where m.lab_id = target_lab and m.status = 'active' and lower(u.email) = address) then
      raise exception '이미 참여 중인 구성원입니다.';
    end if;
    insert into public.invites (lab_id, role, email, created_by) values (target_lab, new_role, address, me)
    on conflict (lab_id, email) do update
      set role = excluded.role, created_by = excluded.created_by, created_at = now(), expires_at = excluded.expires_at;
    return null;
  end if;
  -- UUID에서 값이 고정된 자리를 뺀 8바이트를 쓴다. 헷갈리는 I, O, 0, 1은 제외한다.
  foreach spot in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    code := code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(random, spot) & 31) + 1, 1);
  end loop;
  insert into public.invites (lab_id, role, code_hash, created_by) values (target_lab, new_role, private.hash_code(code), me)
  on conflict (lab_id) where code_hash is not null do update
    set role = excluded.role, code_hash = excluded.code_hash, created_by = excluded.created_by,
      created_at = now(), expires_at = excluded.expires_at;
  return code;
end $$;

create function public.my_invites() returns table (id uuid, lab_name text, role public.member_role)
language sql stable security definer set search_path = '' as $$
  select i.id, l.name, i.role from public.invites i join public.labs l on l.id = i.lab_id
  where i.email = private.my_email() and i.expires_at > now()
    and not exists (select 1 from public.memberships m
      where m.lab_id = i.lab_id and m.user_id = (select auth.uid()) and m.status = 'active')
  order by i.created_at
$$;

-- 실패 횟수를 남겨야 하므로 틀린 코드는 오류 대신 null을 돌려준다.
create function public.accept_invite(invite_code text default null, invite_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  invite public.invites;
begin
  if private.my_email() is null then raise exception '이메일 인증을 먼저 완료해 주세요.'; end if;
  if invite_id is not null then
    delete from public.invites i where i.id = invite_id and i.email = private.my_email() and i.expires_at > now() returning * into invite;
  else
    -- 같은 사용자의 동시 요청이 횟수 제한을 피하지 못하게 한 번에 하나씩 처리한다.
    perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
    delete from public.invite_attempts a where a.user_id = me and a.attempted_at < now() - interval '15 minutes';
    if (select count(*) from public.invite_attempts a where a.user_id = me) >= 10 then
      raise exception '초대 코드를 여러 번 잘못 입력했습니다. 15분 뒤 다시 시도해 주세요.';
    end if;
    delete from public.invites i where i.code_hash = private.hash_code(coalesce(invite_code, '')) and i.expires_at > now() returning * into invite;
  end if;
  if invite.id is null then
    if invite_id is null then insert into public.invite_attempts (user_id) values (me); end if;
    return null;
  end if;
  perform private.add_member(invite.lab_id, invite.role);
  delete from public.invites i where i.lab_id = invite.lab_id and i.email = private.my_email();
  return invite.lab_id;
end $$;

create function public.decline_invite(invite_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.invites i where i.id = invite_id and i.email = private.my_email()
$$;

revoke all on function private.hash_code(text), private.my_email(), private.add_member(uuid, public.member_role)
  from public, anon, authenticated;
revoke all on function public.create_lab(text, text), public.update_my_profile(uuid, text, text, text),
  public.create_invite(uuid, public.member_role, text), public.my_invites(),
  public.accept_invite(text, uuid), public.decline_invite(uuid) from public, anon;
grant execute on function public.create_lab(text, text), public.update_my_profile(uuid, text, text, text),
  public.create_invite(uuid, public.member_role, text), public.my_invites(),
  public.accept_invite(text, uuid), public.decline_invite(uuid) to authenticated;
