-- 자료 열람 정책을 검토 이력에도 적용한다. 한 자료에는 한 건의 진행 중인 요청만 둔다.
create table public.archive_reviews (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null,
  item_id uuid not null references public.archive_items(id) on delete cascade,
  version int not null check(version > 0),
  reviewer_id uuid not null,
  due_on date,
  note text check(char_length(note)<=2000),
  state text not null default 'requested' check(state in ('requested','approved','changes','cancelled')),
  response text check(char_length(response)<=5000),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  foreign key(lab_id,reviewer_id) references public.memberships(lab_id,user_id)
);
create unique index archive_one_request on public.archive_reviews(item_id) where state='requested';
create index archive_review_history on public.archive_reviews(item_id,created_at);
alter table public.archive_reviews enable row level security;
create policy read_review_with_item on public.archive_reviews for select to authenticated
  using (exists(select from public.archive_items i where i.id=item_id));
revoke all on public.archive_reviews from anon, authenticated;
grant select on public.archive_reviews to authenticated;
grant all on public.archive_reviews to service_role;
insert into public.archive_reviews(lab_id,item_id,version,reviewer_id,due_on,note,created_at)
  select lab_id,id,1,reviewer_id,review_due,review_note,updated_at from public.archive_items where reviewer_id is not null;

create function private.archive_cancel_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.archive_reviews set state='cancelled',answered_at=now() where item_id=new.id and state='requested';
  return new;
end $$;
revoke all on function private.archive_cancel_review() from public,anon,authenticated;
create trigger cancel_review after update of reviewer_id on public.archive_items for each row
  when (old.reviewer_id is not null and new.reviewer_id is null) execute function private.archive_cancel_review();

-- 이전에 탈퇴했거나 참여가 종료된 검토자의 미결 요청도 이력은 남기고 해제한다.
update public.archive_items i set reviewer_id=null, review_due=null, review_note=null
  where reviewer_id is not null and (
    not exists (select from public.memberships m where m.lab_id=i.lab_id and m.user_id=i.reviewer_id and m.status='active')
    or (i.visibility='participants' and not exists (select from public.archive_participants a
      where a.study_id=i.study_id and a.user_id=i.reviewer_id)));

create function private.archive_reviewer_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.archive_items i set reviewer_id=null, review_due=null, review_note=null, updated_at=now()
    where i.lab_id=new.lab_id and i.reviewer_id=new.user_id
      and exists (select from public.archive_reviews r where r.item_id=i.id and r.state='requested');
  return new;
end $$;
revoke all on function private.archive_reviewer_left() from public,anon,authenticated;
create trigger release_pending_reviews after update of status on public.memberships for each row
  when (old.status='active' and new.status='left') execute function private.archive_reviewer_left();

create or replace function public.archive_review(target_lab uuid, item uuid, reviewer uuid, due date, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  perform from public.memberships where lab_id=target_lab and user_id=reviewer and status='active' for share;
  if not found or not private.is_active_member(target_lab) or reviewer=actor
    then raise exception '검토자를 확인하세요.'; end if;
  update public.archive_items i set reviewer_id = reviewer, review_due = due, review_note = note, updated_at = now()
    where i.lab_id = target_lab and i.id = item and i.owner_id = actor and i.deleted_at is null
      and i.source <> 'internal' and (i.visibility = 'all' or (i.visibility = 'participants' and exists (
        select from public.archive_participants a where a.study_id = i.study_id and a.user_id = reviewer)));
  if not found then raise exception '자료 등록자와 검토자의 열람 권한을 확인하세요.'; end if;
  if exists(select from public.archive_reviews where item_id=item and state='requested')
    then raise exception '이미 검토가 진행 중입니다.'; end if;
  insert into public.archive_reviews(lab_id,item_id,version,reviewer_id,due_on,note)
    values(target_lab,item,coalesce((select max(number) from public.item_versions where item_id=item),1),reviewer,due,note);
  insert into public.audit_logs (lab_id, actor_id, action, item_id) values (target_lab, actor, 'review.request', item);
end $$;


create function public.archive_respond(target_lab uuid,item uuid,request_id uuid,decision text,reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if decision not in ('approved','changes') or decision is null or char_length(reason)>5000
    or (decision='changes' and coalesce(btrim(reason),'')='') then raise exception '수정 요청 사유와 응답을 확인하세요.'; end if;
  perform from public.archive_items i where i.id=item and i.lab_id=target_lab and i.deleted_at is null
    and i.reviewer_id=actor and private.is_active_member(target_lab)
    and (i.visibility='all' or (i.visibility='participants' and private.is_study_member(i.study_id))) for update;
  if not found then raise exception '검토 응답 권한이 없습니다.'; end if;
  update public.archive_reviews set state=decision,response=nullif(btrim(reason),''),answered_at=now()
    where id=request_id and item_id=item and reviewer_id=actor and state='requested'
    and version=coalesce((select max(number) from public.item_versions where item_id=item),1);
  if not found then raise exception '이미 처리되었거나 이전 버전의 요청입니다.'; end if;
  update public.archive_items set updated_at=now() where id=item;
  insert into public.audit_logs(lab_id,actor_id,action,item_id) values(target_lab,actor,'review.'||decision,item);
end $$;

-- 최초 원본은 기존 경로를 사용하고 수정본은 버전 UUID까지 확인한다.
create or replace function private.archive_own_path(object_key text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select from public.memberships m
    where m.user_id = (select auth.uid()) and m.status = 'active'
      and m.lab_id::text = split_part(object_key, '/', 1)
      and split_part(object_key, '/', 2) = m.user_id::text
      and split_part(object_key, '/', 3) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      and (array_length(string_to_array(object_key, '/'), 1) = 3
        or (array_length(string_to_array(object_key, '/'), 1) = 4
          and split_part(object_key, '/', 4) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')))
$$;

create or replace function public.archive_download_key(target_lab uuid, item uuid, file_version int) returns text
language sql stable security invoker set search_path = '' as $$
  select v.storage_key
    from public.archive_items i
    join public.item_versions v on v.lab_id = i.lab_id and v.item_id = i.id
   where i.lab_id = target_lab and i.id = item and i.source = 'upload'
     and i.deleted_at is null and not i.purging and v.number = file_version
     and v.storage_key = i.lab_id::text || '/' || i.owner_id::text || '/' || i.id::text
        || case when v.number=1 then '' else '/' || v.id::text end
$$;

create function public.archive_revise(target_lab uuid,item uuid,request_id uuid,revision uuid,original_name text,changes text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  prior public.archive_reviews;
  object_key text := target_lab::text||'/'||actor::text||'/'||item::text||'/'||revision::text;
  meta jsonb;
begin
  perform from public.archive_items i where i.id=item and i.lab_id=target_lab and i.owner_id=actor
    and i.source='upload' and i.deleted_at is null and private.is_active_member(target_lab) for update;
  if not found then raise exception '수정본을 등록할 수 없습니다.'; end if;
  select * into prior from public.archive_reviews where item_id=item order by created_at desc limit 1;
  if prior.id is distinct from request_id or request_id is null or prior.state <> 'changes'
    or prior.version <> (select max(number) from public.item_versions where item_id=item)
    then raise exception '현재 버전의 수정 요청을 확인하세요.'; end if;
  if coalesce(char_length(btrim(changes)),0) not between 1 and 5000 or coalesce(char_length(original_name),0) not between 1 and 255
    then raise exception '파일명과 변경 내용을 확인하세요.'; end if;
  select metadata into meta from storage.objects where bucket_id='archive' and name=object_key and owner_id=actor::text for share;
  if meta->>'size' is null or (meta->>'size')::bigint not between 0 and 52428800 then raise exception '파일과 용량을 확인하세요.'; end if;
  insert into public.item_versions(id,lab_id,item_id,number,storage_key,file_name,mime_type,size,change_note,uploaded_by)
    values(revision,target_lab,item,prior.version+1,object_key,original_name,coalesce(meta->>'mimetype','application/octet-stream'),
      (meta->>'size')::bigint,btrim(changes),actor);
  perform public.archive_review(target_lab,item,prior.reviewer_id,null,btrim(left(changes,2000)));
end $$;

alter table public.comments
  add column page_number integer check(page_number between 1 and 100000),
  add column parent_id uuid references public.comments(id) on delete cascade,
  add column resolved boolean not null default false;
update public.comments c set version_id=v.id from public.item_versions v
  where c.item_id=v.item_id and v.number=1 and c.version_id is null;

create function public.archive_feedback(target_lab uuid,item uuid,message text,version_number int,
  page_num int,reply_to uuid,resolve_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); doc public.archive_items; vid uuid;
begin
  select * into doc from public.archive_items i where i.id=item and i.lab_id=target_lab and i.deleted_at is null
    and i.source<>'internal' and private.is_active_member(target_lab) and (i.owner_id=actor or i.visibility='all'
      or (i.visibility='participants' and private.is_study_member(i.study_id))) for update;
  if not found then raise exception '댓글을 작성할 수 없는 자료입니다.'; end if;
  if resolve_id is not null then
    update public.comments set resolved=not resolved where id=resolve_id and item_id=item
      and (author_id=actor or doc.owner_id=actor) and parent_id is null;
    if not found then raise exception '댓글을 변경할 수 없습니다.'; end if;
  else
    if doc.source='upload' then
      select id into vid from public.item_versions where item_id=item and number=version_number;
      if not found then raise exception '대상 버전을 확인하세요.'; end if;
    end if;
    if reply_to is not null and not exists(select from public.comments c where c.id=reply_to and c.item_id=item
      and c.version_id is not distinct from vid and c.parent_id is null) then raise exception '원래 댓글을 확인하세요.'; end if;
    if coalesce(char_length(btrim(message)),0) not between 1 and 5000 then raise exception '댓글을 입력하세요.'; end if;
    insert into public.comments(lab_id,item_id,source,author_id,body,version_id,page_number,parent_id)
      values(target_lab,item,doc.source,actor,btrim(message),vid,page_num,reply_to);
  end if;
  update public.archive_items set updated_at=now() where id=item;
  insert into public.audit_logs(lab_id,actor_id,action,item_id) values(target_lab,actor,'comment.feedback',item);
end $$;

revoke all on function public.archive_respond(uuid,uuid,uuid,text,text), public.archive_revise(uuid,uuid,uuid,uuid,text,text),
  public.archive_feedback(uuid,uuid,text,int,int,uuid,uuid) from public,anon;
grant execute on function public.archive_respond(uuid,uuid,uuid,text,text), public.archive_revise(uuid,uuid,uuid,uuid,text,text),
  public.archive_feedback(uuid,uuid,text,int,int,uuid,uuid) to authenticated;
