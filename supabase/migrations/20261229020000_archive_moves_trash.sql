-- 기존 휴지통에는 새 보관 기한을 소급 적용하지 않는다.
alter table public.archive_items add column expires_at timestamptz;
create or replace function public.archive_trash(target_lab uuid, items uuid[], operation text) returns text[]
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
      when 'restore' then i.deleted_at is not null and not i.purging and (i.expires_at is null or i.expires_at>now())
      when 'expire' then i.deleted_at is not null and i.expires_at<=now()
      when 'prepare' then i.deleted_at is not null
      when 'finish' then i.purging
      else false end order by i.id for update;
  get diagnostics locked = row_count;
  if locked <> cardinality(items)
    then raise exception '자료 상태가 변경되었거나 권한이 없습니다. 새로고침 후 다시 시도하세요.'; end if;
  if operation = 'trash' then
    update public.archive_items set deleted_at = now(), deleted_by = actor, expires_at = now()+interval '30 days', updated_at = now() where id = any(items);
  elsif operation = 'restore' then
    update public.archive_items set deleted_at = null, deleted_by = null, expires_at = null, updated_at = now() where id = any(items);
  elsif operation in ('prepare','expire') then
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


create function public.archive_move(target_lab uuid,item uuid,origin uuid,destination uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); doc public.archive_items;
begin
  if not private.is_active_member(target_lab) or origin is not distinct from destination
    then raise exception '연구실과 이동 위치를 확인하세요.'; end if;
  if destination is not null then
    perform from public.studies s where s.lab_id=target_lab and s.id=destination for share;
    if not found or not exists(select from public.archive_participants a where a.lab_id=target_lab
      and a.study_id=destination and a.user_id=actor) then raise exception '참여 중인 연구로만 이동할 수 있습니다.'; end if;
  end if;
  select * into doc from public.archive_items i where i.id=item and i.lab_id=target_lab and i.owner_id=actor
    and i.study_id is not distinct from origin and i.deleted_at is null and i.source='upload' for update;
  if not found then raise exception '자료 위치가 변경되었거나 이동 권한이 없습니다.'; end if;
  if origin is not null and not private.is_study_member(origin) then raise exception '참여 중인 연구의 자료만 이동할 수 있습니다.'; end if;
  if destination is null and (doc.visibility='participants' or doc.ai_audience='participants')
    then raise exception '참여자 전용 자료는 공통 자료로 이동할 수 없습니다.'; end if;
  if exists(select from public.archive_reviews where item_id=item and state='requested')
    then raise exception '검토를 마친 뒤 이동해 주세요.'; end if;
  update public.archive_items set study_id=destination, updated_at=now(),
    reviewer_id=null,review_note=null,review_due=null where id=item;
  insert into public.audit_logs(lab_id,actor_id,action,item_id) values(target_lab,actor,'item.move',item);
end $$;
revoke all on function public.archive_move(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.archive_move(uuid,uuid,uuid,uuid) to authenticated;

create or replace function public.archive_workspace(target_lab uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
      'userId', m.user_id, 'name', m.name)), '[]')
      from public.memberships m where m.lab_id = l.id and m.status = 'active'),
    'folders', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'project', p.name, 'year', p.year, 'leadId', p.lead_user_id, 'status', p.status,
      'starts',p.starts_on,'ends',p.ends_on,'updatedAt',p.updated_at,
      'participants',(select coalesce(jsonb_agg(pm.user_id),'[]') from public.project_members pm
        join public.memberships m on m.lab_id=pm.lab_id and m.user_id=pm.user_id
        where pm.project_id=p.id and pm.left_at is null and m.status='active')
      ) order by p.year desc,p.starts_on,p.name),'[]') from public.projects p where p.lab_id=l.id),
    'studies', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'projectId',s.project_id, 'leadId',s.lead_user_id, 'status',s.status,
      'starts',s.starts_on,'ends',s.ends_on,'updatedAt',s.updated_at, 'year', p.year, 'project', p.name, 'research', s.name,
      'participants', (select coalesce(jsonb_agg(a.user_id), '[]')
        from public.archive_participants a where a.study_id = s.id)
    ) order by p.year desc, p.name, s.name), '[]')
      from public.studies s join public.projects p on p.id = s.project_id where s.lab_id = l.id),
    'items', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', i.id, 'studyId', i.study_id, 'name', i.name, 'category', i.category,
      'source', i.source, 'description', i.description, 'location', i.location,
      'visibility', i.visibility, 'aiSearch', i.ai_search, 'aiAudience', i.ai_audience,
      'ownerId', i.owner_id, 'owner', owner.name, 'createdAt', i.created_at, 'updatedAt', i.updated_at,
      'deletedAt', i.deleted_at, 'deletedBy',i.deleted_by,
      'expiresAt',i.expires_at,'expired',i.expires_at<=now(), 'purging', i.purging, 'reviewerId', i.reviewer_id,
      'reviewer', reviewer.name, 'reviewDue', i.review_due, 'reviewNote', i.review_note,
      'version', coalesce(v.number, 1), 'size', coalesce(v.size, 0), 'fileName', v.file_name,
      'storageKey', v.storage_key, 'mimeType', v.mime_type,
      'reviews', (select coalesce(jsonb_agg(jsonb_build_object(
         'id',r.id,'version',r.version,'reviewerId',r.reviewer_id,'reviewer',rm.name,'status',r.state,
         'due',r.due_on,'note',r.note,'response',r.response,'createdAt',r.created_at,'answeredAt',r.answered_at
       ) order by r.created_at desc),'[]') from public.archive_reviews r
         join public.memberships rm on rm.lab_id=r.lab_id and rm.user_id=r.reviewer_id where r.item_id=i.id),
      'versions', (select coalesce(jsonb_agg(jsonb_build_object(
         'version',iv.number,'fileName',iv.file_name,'mimeType',iv.mime_type,'size',iv.size,
         'changes',iv.change_note,'createdAt',iv.created_at,'uploader',um.name
       ) order by iv.number desc),'[]') from public.item_versions iv
         join public.memberships um on um.lab_id=iv.lab_id and um.user_id=iv.uploaded_by where iv.item_id=i.id),
      'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'author', m.name,
          'version',coalesce(cv.number,1),'page',c.page_number,'parentId',c.parent_id,
          'authorId',c.author_id,'resolved',c.resolved,'body', c.body, 'createdAt', c.created_at) order by c.created_at, c.id), '[]')
        from public.comments c join public.memberships m on m.lab_id = c.lab_id and m.user_id = c.author_id
        left join public.item_versions cv on cv.id=c.version_id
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
