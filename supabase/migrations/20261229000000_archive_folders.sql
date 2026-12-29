-- 기존 ID와 자료를 유지하고 사업과 연구를 따로 관리한다.
alter type public.project_status add value if not exists 'planned';
alter table public.projects add column updated_at timestamptz not null default now();
alter table public.studies
  add column updated_at timestamptz not null default now(),
  add column starts_on date,
  add column ends_on date,
  add column status public.project_status not null default 'active',
  add constraint study_dates check (ends_on >= starts_on);

create function private.archive_manager(lab uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from public.memberships m where m.lab_id = lab and m.user_id = auth.uid()
    and m.status = 'active' and m.role in ('owner','admin'))
$$;

create function public.archive_save_project(target_lab uuid, project uuid, title text, project_year int,
  starts date, ends date, state public.project_status, lead_id uuid, participants uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pid uuid := coalesce(project, gen_random_uuid());
  people uuid[];
begin
  if not private.is_active_member(target_lab) then raise exception '연구실 소속을 확인하세요.'; end if;
  if project is not null then
    perform from public.projects p where p.id = project and p.lab_id = target_lab
      and (p.lead_user_id = actor or private.archive_manager(target_lab)) for update;
    if not found then raise exception '사업 관리 권한이 없습니다.'; end if;
  end if;
  if coalesce(char_length(btrim(title)),0) not between 1 and 80 or coalesce(project_year,0) not between 1900 and 9999
     or starts is null or ends is null or ends < starts or state is null then
    raise exception '사업명, 연도, 기간과 상태를 확인하세요.';
  end if;
  select array_agg(distinct person) into people from unnest(array_append(participants,lead_id)) person;
  if lead_id is null or cardinality(people) <> (select count(*) from public.memberships m
    where m.lab_id = target_lab and m.status = 'active' and m.user_id = any(people))
    then raise exception '참여 멤버와 책임자를 확인하세요.'; end if;
  if project is null then
    insert into public.projects(id,lab_id,name,year,starts_on,ends_on,status,lead_user_id)
      values(pid,target_lab,btrim(title),project_year,starts,ends,state,lead_id);
  else
    if exists(select from public.study_members s where s.project_id = pid and s.left_at is null
      and not (s.user_id = any(people))) then raise exception '참여 중인 연구에서 먼저 멤버를 제외해 주세요.'; end if;
    update public.projects set name=btrim(title), year=project_year, starts_on=starts, ends_on=ends,
      status=state, lead_user_id=lead_id, updated_at=now() where id=pid;
    update public.project_members set left_at=now() where project_id=pid and left_at is null and not (user_id=any(people));
  end if;
  insert into public.project_members(lab_id,project_id,user_id)
    select target_lab,pid,person from unnest(people) person
    on conflict(project_id,user_id) do update set left_at=null, joined_at=now()
      where project_members.left_at is not null;
  insert into public.audit_logs(lab_id,actor_id,action) values(target_lab,actor,
    case when project is null then 'project.create' else 'project.update' end);
  return pid;
exception when unique_violation then raise exception '같은 연도에 동일한 이름의 사업이 있습니다.';
end $$;

create function public.archive_save_study(target_lab uuid, project uuid, study uuid, title text,
  starts date, ends date, state public.project_status, lead_id uuid, participants uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sid uuid := coalesce(study,gen_random_uuid());
  people uuid[];
  manager boolean;
begin
  if not private.is_active_member(target_lab) then raise exception '연구실 소속을 확인하세요.'; end if;
  select private.archive_manager(target_lab) or coalesce(p.lead_user_id=actor,false) into manager
    from public.projects p where p.id=project and p.lab_id=target_lab for update;
  if not found then raise exception '선택한 사업을 확인하세요.'; end if;
  if study is null then
    if not manager and not exists(select from public.project_members where project_id=project and user_id=actor and left_at is null)
      then raise exception '사업 참여 멤버만 연구를 추가할 수 있습니다.'; end if;
  else
    perform from public.studies s where s.id=sid and s.project_id=project and s.lab_id=target_lab
      and (manager or s.lead_user_id=actor) for update;
    if not found then raise exception '연구 관리 권한이 없습니다.'; end if;
  end if;
  if coalesce(char_length(btrim(title)),0) not between 1 and 80 or ends < starts or state is null
    then raise exception '연구명, 기간과 상태를 확인하세요.'; end if;
  select array_agg(distinct person) into people from unnest(array_append(participants,lead_id)) person;
  if lead_id is null or cardinality(people) <> (select count(*) from public.project_members p
    join public.memberships m on m.lab_id=p.lab_id and m.user_id=p.user_id
    where p.project_id=project and p.left_at is null and p.user_id=any(people) and m.status='active')
    then raise exception '선택한 사업의 멤버 중에서 참여자와 담당자를 지정하세요.'; end if;
  if study is null then
    insert into public.studies(id,lab_id,project_id,name,lead_user_id,starts_on,ends_on,status)
      values(sid,target_lab,project,btrim(title),lead_id,starts,ends,state);
  else
    update public.studies set name=btrim(title), lead_user_id=lead_id, starts_on=starts, ends_on=ends,
      status=state, updated_at=now() where id=sid;
    update public.study_members set left_at=now() where study_id=sid and left_at is null and not (user_id=any(people));
    -- 더 이상 자료를 볼 수 없는 검토자에게 요청이 남지 않게 한다.
    update public.archive_items set reviewer_id=null,review_due=null,review_note=null
      where study_id=sid and visibility='participants' and not (reviewer_id=any(people));
  end if;
  insert into public.study_members(lab_id,project_id,study_id,user_id)
    select target_lab,project,sid,person from unnest(people) person
    on conflict(study_id,user_id) do update set left_at=null,joined_at=now() where study_members.left_at is not null;
  update public.projects set updated_at=now() where id=project;
  insert into public.audit_logs(lab_id,actor_id,action) values(target_lab,actor,
    case when study is null then 'study.create' else 'study.update' end);
  return sid;
exception when unique_violation then raise exception '이 사업에 같은 이름의 연구가 있습니다.';
end $$;

-- 구버전에서 기존 사업에 임의로 멤버를 추가하지 못하도록 동일한 검사를 거친다.
create or replace function public.archive_add_study(target_lab uuid, project_year int, project_name text,
  study_name text, participants uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid; actor uuid := auth.uid();
begin
  if not private.is_active_member(target_lab) then raise exception '연구실 소속을 확인하세요.'; end if;
  select id into pid from public.projects where lab_id=target_lab and year=project_year and name=btrim(project_name) for update;
  if pid is null then
    pid := public.archive_save_project(target_lab,null,project_name,project_year,make_date(project_year,1,1),
      make_date(project_year,12,31),'active',actor,participants);
  elsif exists(select from public.studies where project_id=pid and name=btrim(study_name))
    then raise exception '이 사업에 같은 이름의 연구가 있습니다.';
  end if;
  return public.archive_save_study(target_lab,pid,null,study_name,null,null,'active',actor,participants);
end $$;

revoke all on function private.archive_manager(uuid),
  public.archive_save_project(uuid,uuid,text,int,date,date,public.project_status,uuid,uuid[]),
  public.archive_save_study(uuid,uuid,uuid,text,date,date,public.project_status,uuid,uuid[]) from public,anon;
grant execute on function public.archive_save_project(uuid,uuid,text,int,date,date,public.project_status,uuid,uuid[]),
  public.archive_save_study(uuid,uuid,uuid,text,date,date,public.project_status,uuid,uuid[]) to authenticated;
