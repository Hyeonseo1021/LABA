-- 같은 연구실에서 구성원용과 관리자용 코드를 각각 하나씩 유지한다.
-- 기존 코드의 해시와 만료 시각은 바꾸지 않는다.
drop function public.my_invites();
drop function public.decline_invite(uuid);
drop function public.create_invite(uuid, public.member_role, text);
drop function public.accept_invite(text, uuid);

-- 과거 이메일 초대 행은 그대로 보존한다. 새 행은 초대 코드만 허용한다.
alter table public.invites add constraint invites_code_only check (email is null and code_hash is not null) not valid;
create unique index invites_one_code_per_role on public.invites (lab_id, role) where code_hash is not null;
drop index public.invites_one_code;

create function public.create_invite(target_lab uuid, new_role public.member_role) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  my_role public.member_role;
  random_bytes bytea := uuid_send(gen_random_uuid());
  code text := '';
  spot int;
begin
  select m.role into my_role from public.memberships m
    where m.lab_id = target_lab and m.user_id = me and m.status = 'active';
  if my_role is null or my_role = 'member' or new_role is null or new_role = 'owner'
    or (new_role = 'admin' and my_role <> 'owner') then
    raise exception '이 권한으로 구성원을 초대할 수 없습니다.';
  end if;
  -- UUID의 버전과 변형 비트가 없는 바이트만 사용하고 I, O, 0, 1은 제외한다.
  foreach spot in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    code := code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(random_bytes, spot) & 31) + 1, 1);
  end loop;
  insert into public.invites (lab_id, role, code_hash, created_by)
    values (target_lab, new_role, private.hash_code(code), me)
  on conflict (lab_id, role) where code_hash is not null do update
    set code_hash = excluded.code_hash, created_by = excluded.created_by,
        created_at = excluded.created_at, expires_at = excluded.expires_at;
  insert into public.audit_logs (lab_id, actor_id, action) values (target_lab, me, 'invite.create');
  return code;
end $$;

create function public.accept_invite(invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  invite public.invites;
begin
  if private.my_email() is null then raise exception '이메일 인증을 먼저 완료해 주세요.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  delete from public.invite_attempts a where a.user_id = me and a.attempted_at < now() - interval '15 minutes';
  if (select count(*) from public.invite_attempts a where a.user_id = me) >= 10 then
    raise exception '초대 코드를 여러 번 잘못 입력했습니다. 15분 뒤 다시 시도해 주세요.';
  end if;

  -- 참여와 코드 재발급을 같은 행에서 직렬화한다. 관리자 코드는 첫 가입이 성공해야 소진된다.
  select i.* into invite from public.invites i
    where i.code_hash = private.hash_code(invite_code) and i.expires_at > now()
    for update;
  if not found then
    insert into public.invite_attempts (user_id) values (me);
    return null;
  end if;
  perform private.add_member(invite.lab_id, invite.role);
  if invite.role = 'admin' then
    delete from public.invites where id = invite.id;
  end if;
  return invite.lab_id;
end $$;

revoke all on function public.create_invite(uuid, public.member_role), public.accept_invite(text) from public, anon;
grant execute on function public.create_invite(uuid, public.member_role), public.accept_invite(text) to authenticated;
notify pgrst, 'reload schema';
