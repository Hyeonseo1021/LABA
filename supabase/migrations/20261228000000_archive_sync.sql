-- 아카이브의 쓰기는 로그인한 사용자의 RPC에서만 처리한다.
alter table public.archive_items
  add column reviewer_id uuid,
  add column review_due date,
  add column review_note text check (char_length(review_note) <= 2000),
  add column purging boolean not null default false,
  add foreign key (lab_id, reviewer_id) references public.memberships (lab_id, user_id),
  add check (not purging or deleted_at is not null),
  add check (source <> 'internal' or (reviewer_id is null and review_note is null and review_due is null));

-- 휴지통은 등록자만 본다. 파일 버전과 댓글은 기존 부모 자료의 RLS를 그대로 따른다.
create policy archive_trash_owner on public.archive_items as restrictive for select to authenticated
  using (deleted_at is null or owner_id = (select auth.uid()));

-- 저장 키는 연구실/등록자/자료 UUID로 고정한다. 실제 파일명은 item_versions에만 쓴다.
create function private.archive_own_path(object_key text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select from public.memberships m
    where m.user_id = (select auth.uid()) and m.status = 'active'
      and m.lab_id::text = split_part(object_key, '/', 1)
      and split_part(object_key, '/', 2) = m.user_id::text
      and split_part(object_key, '/', 3) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      and array_length(string_to_array(object_key, '/'), 1) = 3)
$$;

-- 등록 실패 후 정리하거나 영구 삭제를 시작한 파일만 제거할 수 있다.
create function private.archive_removable(object_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.archive_own_path(object_key) and not exists (
    select from public.item_versions v join public.archive_items i on i.id = v.item_id
    where v.storage_key = object_key and not i.purging)
$$;
revoke all on function private.archive_own_path(text), private.archive_removable(text) from public, anon;
grant execute on function private.archive_own_path(text), private.archive_removable(text) to authenticated;

create policy archive_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'archive' and private.archive_own_path(name));
create policy archive_download on storage.objects for select to authenticated
  using (bucket_id = 'archive' and (
    private.archive_own_path(name)
    or exists (select from public.item_versions v where v.storage_key = storage.objects.name)));
create policy archive_remove on storage.objects for delete to authenticated
  using (bucket_id = 'archive' and private.archive_removable(name));

-- 프로젝트와 연구 참여가 모두 유효한 명단을 공유한다.
create view public.archive_participants with (security_invoker = true) as
  select s.lab_id, s.study_id, s.user_id
  from public.study_members s
  join public.project_members p on p.project_id = s.project_id and p.user_id = s.user_id
  join public.memberships m on m.lab_id = s.lab_id and m.user_id = s.user_id
  where s.left_at is null and p.left_at is null and m.status = 'active';
revoke all on public.archive_participants from public, anon, authenticated;
grant select on public.archive_participants to authenticated;

-- RLS를 적용한 한 시점의 목록. 목록에는 원본 파일이 포함되지 않는다.
create function public.archive_workspace(target_lab uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
      'userId', m.user_id, 'name', m.name)), '[]')
      from public.memberships m where m.lab_id = l.id and m.status = 'active'),
    'studies', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'year', p.year, 'project', p.name, 'research', s.name,
      'participants', (select coalesce(jsonb_agg(a.user_id), '[]')
        from public.archive_participants a where a.study_id = s.id)
    ) order by p.year desc, p.name, s.name), '[]')
      from public.studies s join public.projects p on p.id = s.project_id where s.lab_id = l.id),
    'items', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', i.id, 'studyId', i.study_id, 'name', i.name, 'category', i.category,
      'source', i.source, 'description', i.description, 'location', i.location,
      'visibility', i.visibility, 'aiSearch', i.ai_search, 'aiAudience', i.ai_audience,
      'ownerId', i.owner_id, 'owner', owner.name, 'createdAt', i.created_at, 'updatedAt', i.updated_at,
      'deletedAt', i.deleted_at, 'purging', i.purging, 'reviewerId', i.reviewer_id,
      'reviewer', reviewer.name, 'reviewDue', i.review_due, 'reviewNote', i.review_note,
      'version', coalesce(v.number, 1), 'size', coalesce(v.size, 0), 'fileName', v.file_name,
      'storageKey', v.storage_key, 'mimeType', v.mime_type,
      'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'author', m.name,
          'body', c.body, 'createdAt', c.created_at) order by c.created_at, c.id), '[]')
        from public.comments c join public.memberships m on m.lab_id = c.lab_id and m.user_id = c.author_id
        where c.item_id = i.id)
    )) order by i.created_at desc, i.id), '[]')
      from public.archive_items i
      join public.memberships owner on owner.lab_id = i.lab_id and owner.user_id = i.owner_id
      left join public.memberships reviewer on reviewer.lab_id = i.lab_id and reviewer.user_id = i.reviewer_id
      left join lateral (select * from public.item_versions iv where iv.item_id = i.id
        order by iv.number desc limit 1) v on true
      where i.lab_id = l.id)
  ) from public.labs l where l.id = target_lab
$$;

create function public.archive_add_study(target_lab uuid, project_year int, project_name text,
  study_name text, participants uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  project uuid;
  study uuid;
  people uuid[];
begin
  if not private.is_active_member(target_lab) then raise exception '연구실 소속을 확인하세요.'; end if;
  if project_year not between 1900 and 9999 or char_length(btrim(project_name)) not between 1 and 80
    or char_length(btrim(study_name)) not between 1 and 80 then raise exception '사업 연도와 이름을 확인하세요.'; end if;
  select array_agg(distinct person) into people from unnest(array_append(participants, actor)) person;
  if (select count(*) from public.memberships where lab_id = target_lab and status = 'active'
      and user_id = any(people)) <> cardinality(people) then raise exception '연구 참여자를 확인하세요.'; end if;
  insert into public.projects (lab_id, year, name, lead_user_id)
    values (target_lab, project_year, btrim(project_name), actor)
    on conflict (lab_id, year, name) do nothing;
  select id into project from public.projects where lab_id = target_lab and year = project_year
    and name = btrim(project_name) for update;
  insert into public.studies (lab_id, project_id, name, lead_user_id)
    values (target_lab, project, btrim(study_name), actor)
    on conflict (project_id, name) do nothing returning id into study;
  if study is null then raise exception '이 사업에 같은 이름의 연구가 있습니다.'; end if;
  -- 기존 사업에서 탈퇴한 사람의 권한을 다른 연구 생성으로 되살리지 않는다.
  if exists (select from public.project_members where project_id = project and user_id = any(people)
      and left_at is not null) then raise exception '사업 참여가 종료된 구성원이 있습니다.'; end if;
  insert into public.project_members (lab_id, project_id, user_id)
    select target_lab, project, person from unnest(people) person on conflict do nothing;
  insert into public.study_members (lab_id, project_id, study_id, user_id)
    select target_lab, project, study, person from unnest(people) person;
  insert into public.audit_logs (lab_id, actor_id, action) values (target_lab, actor, 'study.create');
  return study;
end $$;

create function public.archive_add_item(target_lab uuid, item uuid, study uuid, title text, category_name text,
  kind public.item_source, address text, details text, audience public.audience, searchable boolean,
  search_audience public.audience, original_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  object_key text := target_lab::text || '/' || actor::text || '/' || item::text;
  file_meta jsonb;
begin
  if not private.is_active_member(target_lab) then raise exception '연구실 소속을 확인하세요.'; end if;
  if study is not null and not exists (select from public.archive_participants a
    where a.lab_id = target_lab and a.study_id = study and a.user_id = actor)
    then raise exception '참여 중인 연구만 선택할 수 있습니다.'; end if;
  if (study is null and (audience = 'participants' or search_audience = 'participants'))
    or (not searchable and search_audience <> 'private')
    or (search_audience <> 'private' and audience <> 'all' and audience <> search_audience)
    then raise exception '자료 열람 범위와 AI 검색 범위를 확인하세요.'; end if;
  if char_length(btrim(title)) not between 1 and 255 or char_length(btrim(category_name)) not between 1 and 80
    or char_length(details) > 10000 then raise exception '자료명, 분류와 설명을 확인하세요.'; end if;
  if (kind = 'link' and (address is null or address !~* '^https?://[^[:space:]]+$' or char_length(address) > 4096))
    or (kind <> 'link' and address is not null) then raise exception '외부 링크 주소를 확인하세요.'; end if;
  if kind = 'internal' and (details is not null or searchable or original_name is not null)
    then raise exception '내부 문서는 분류 정보만 저장할 수 있습니다.'; end if;
  if kind = 'upload' then
    select o.metadata into file_meta from storage.objects o where o.bucket_id = 'archive'
      and o.name = object_key and o.owner_id = actor::text for share;
    if file_meta->>'size' is null or (file_meta->>'size')::bigint not between 0 and 52428800
      or original_name is null or char_length(original_name) not between 1 and 255
      then raise exception '업로드한 파일과 용량을 확인하세요.'; end if;
  end if;
  insert into public.archive_items (id, lab_id, study_id, name, category, source, location, description,
    visibility, ai_search, ai_audience, owner_id)
    values (item, target_lab, study, btrim(title), btrim(category_name), kind, address, details,
      audience, searchable, search_audience, actor);
  if kind = 'upload' then
    insert into public.item_versions (lab_id, item_id, number, storage_key, file_name, mime_type, size, uploaded_by)
      values (target_lab, item, 1, object_key, original_name, coalesce(file_meta->>'mimetype', 'application/octet-stream'),
        (file_meta->>'size')::bigint, actor);
  end if;
  insert into public.audit_logs (lab_id, actor_id, action, item_id) values (target_lab, actor, 'item.create', item);
  return item;
end $$;

create function public.archive_comment(target_lab uuid, item uuid, message text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  kind public.item_source;
begin
  select source into kind from public.archive_items i where i.lab_id = target_lab and i.id = item
    and private.is_active_member(target_lab) and i.deleted_at is null and i.source <> 'internal'
    and (i.owner_id = actor or i.visibility = 'all' or
      (i.visibility = 'participants' and private.is_study_member(i.study_id))) for update;
  if not found then raise exception '댓글을 작성할 수 없는 자료입니다.'; end if;
  if char_length(btrim(message)) not between 1 and 5000 then raise exception '댓글을 1~5000자로 입력하세요.'; end if;
  insert into public.comments (lab_id, item_id, source, author_id, body)
    values (target_lab, item, kind, actor, btrim(message));
  update public.archive_items set updated_at = now() where id = item;
  insert into public.audit_logs (lab_id, actor_id, action, item_id) values (target_lab, actor, 'comment.create', item);
end $$;

create function public.archive_review(target_lab uuid, item uuid, reviewer uuid, due date, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if not private.is_active_member(target_lab) or reviewer = actor or not exists (
    select from public.memberships where lab_id = target_lab and user_id = reviewer and status = 'active')
    then raise exception '검토자를 확인하세요.'; end if;
  update public.archive_items i set reviewer_id = reviewer, review_due = due, review_note = note, updated_at = now()
    where i.lab_id = target_lab and i.id = item and i.owner_id = actor and i.deleted_at is null
      and i.source <> 'internal' and (i.visibility = 'all' or (i.visibility = 'participants' and exists (
        select from public.archive_participants a where a.study_id = i.study_id and a.user_id = reviewer)));
  if not found then raise exception '자료 등록자와 검토자의 열람 권한을 확인하세요.'; end if;
  insert into public.audit_logs (lab_id, actor_id, action, item_id) values (target_lab, actor, 'review.request', item);
end $$;

-- 영구 삭제는 먼저 복구를 잠그고 Storage API로 원본을 지운 뒤 마지막에 DB를 정리한다.
-- 중간에 연결이 끊겨도 휴지통에서 같은 작업을 다시 할 수 있다.
create function public.archive_trash(target_lab uuid, items uuid[], operation text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  keys_to_remove text[] := '{}';
  locked int;
begin
  if not private.is_active_member(target_lab) or coalesce(cardinality(items), 0) = 0 then
    raise exception '연구실과 자료를 확인하세요.';
  end if;
  perform from public.archive_items i where i.lab_id = target_lab and i.owner_id = actor
    and i.id = any(items) and case operation
      when 'trash' then i.deleted_at is null
      when 'restore' then i.deleted_at is not null and not i.purging
      when 'prepare' then i.deleted_at is not null
      when 'finish' then i.purging
      else false end order by i.id for update;
  get diagnostics locked = row_count;
  if locked <> cardinality(items)
    then raise exception '자료 상태가 변경되었거나 권한이 없습니다. 새로고침 후 다시 시도하세요.'; end if;
  if operation = 'trash' then
    update public.archive_items set deleted_at = now(), deleted_by = actor, updated_at = now() where id = any(items);
  elsif operation = 'restore' then
    update public.archive_items set deleted_at = null, deleted_by = null, updated_at = now() where id = any(items);
  elsif operation = 'prepare' then
    update public.archive_items set purging = true where id = any(items);
    select array(select storage_key from public.item_versions where item_id = any(items)) into keys_to_remove;
  else
    if exists (select from public.item_versions v join storage.objects o
      on o.bucket_id = 'archive' and o.name = v.storage_key where v.item_id = any(items))
      then raise exception '파일 삭제가 끝나지 않았습니다. 휴지통 비우기를 다시 시도하세요.'; end if;
    delete from public.comments where item_id = any(items);
    delete from public.item_versions where item_id = any(items);
    delete from public.archive_items where id = any(items);
  end if;
  insert into public.audit_logs (lab_id, actor_id, action, item_id)
    select target_lab, actor, 'item.' || operation, id from unnest(items) id;
  return keys_to_remove;
end $$;

revoke all on function public.archive_workspace(uuid), public.archive_add_study(uuid, int, text, text, uuid[]),
  public.archive_add_item(uuid, uuid, uuid, text, text, public.item_source, text, text, public.audience, boolean, public.audience, text),
  public.archive_comment(uuid, uuid, text), public.archive_review(uuid, uuid, uuid, date, text),
  public.archive_trash(uuid, uuid[], text) from public, anon, authenticated;
grant execute on function public.archive_workspace(uuid), public.archive_add_study(uuid, int, text, text, uuid[]),
  public.archive_add_item(uuid, uuid, uuid, text, text, public.item_source, text, text, public.audience, boolean, public.audience, text),
  public.archive_comment(uuid, uuid, text), public.archive_review(uuid, uuid, uuid, date, text),
  public.archive_trash(uuid, uuid[], text) to authenticated;
