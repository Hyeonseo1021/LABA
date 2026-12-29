-- 연구 아카이브 1단계: 테이블과 읽기 권한.
-- 쓰기 권한은 일부러 열지 않았다. 등록·수정·삭제는 해당 API를 만드는 단계에서 규칙과 함께 연다.

create type public.member_role as enum ('owner', 'admin', 'member');
create type public.member_status as enum ('active', 'left');
create type public.project_status as enum ('active', 'done');
create type public.item_source as enum ('upload', 'link', 'internal');
create type public.audience as enum ('private', 'participants', 'all');

create table public.labs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  institution text not null default '' check (char_length(institution) <= 80),
  created_at timestamptz not null default now()
);

create table public.memberships (
  lab_id uuid not null references public.labs (id),
  user_id uuid not null references auth.users (id),
  role public.member_role not null default 'member',
  status public.member_status not null default 'active',
  name text not null check (char_length(btrim(name)) between 1 and 80),
  department text not null default '',
  position text not null default '',
  joined_at timestamptz not null default now(),
  primary key (lab_id, user_id)
);
create index memberships_user on public.memberships (user_id);
create unique index memberships_one_owner on public.memberships (lab_id) where role = 'owner';

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs (id),
  year int not null check (year between 1900 and 9999),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  status public.project_status not null default 'active',
  starts_on date,
  ends_on date,
  lead_user_id uuid,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (lab_id, id),
  unique (lab_id, year, name),
  foreign key (lab_id, lead_user_id) references public.memberships (lab_id, user_id)
);

create table public.project_members (
  lab_id uuid not null,
  project_id uuid not null,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (project_id, user_id),
  foreign key (lab_id, project_id) references public.projects (lab_id, id),
  foreign key (lab_id, user_id) references public.memberships (lab_id, user_id)
);

create table public.studies (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null,
  project_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  lead_user_id uuid,
  progress int not null default 0 check (progress between 0 and 100),
  due_on date,
  created_at timestamptz not null default now(),
  unique (lab_id, id),
  unique (lab_id, project_id, id),
  unique (project_id, name),
  foreign key (lab_id, project_id) references public.projects (lab_id, id),
  foreign key (lab_id, lead_user_id) references public.memberships (lab_id, user_id)
);

-- project_id를 함께 두어 사업 멤버만 연구 참여자가 될 수 있게 한다.
create table public.study_members (
  lab_id uuid not null,
  project_id uuid not null,
  study_id uuid not null,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (study_id, user_id),
  foreign key (lab_id, project_id, study_id) references public.studies (lab_id, project_id, id),
  foreign key (project_id, user_id) references public.project_members (project_id, user_id)
);

create table public.archive_items (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs (id),
  study_id uuid, -- 비어 있으면 공통 자료
  name text not null check (char_length(btrim(name)) between 1 and 255),
  category text not null,
  source public.item_source not null,
  location text, -- 외부 링크 주소에만 쓴다. NAS 경로는 저장하지 않는다.
  description text,
  visibility public.audience not null default 'private',
  ai_search boolean not null default false,
  ai_audience public.audience not null default 'private',
  owner_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  unique (id, source),
  unique (lab_id, id, source),
  foreign key (lab_id, study_id) references public.studies (lab_id, id),
  foreign key (lab_id, owner_id) references public.memberships (lab_id, user_id),
  foreign key (lab_id, deleted_by) references public.memberships (lab_id, user_id),
  constraint link_has_address check ((source = 'link') = (location is not null)),
  constraint link_is_web_address check (location is null or location ~* '^https?://'),
  constraint internal_title_only check (source <> 'internal' or (description is null and not ai_search)),
  constraint common_has_no_participants check (study_id is not null or visibility <> 'participants'),
  constraint ai_within_visibility check (ai_audience = 'private' or visibility = 'all' or ai_audience = visibility),
  constraint deletion_has_actor check ((deleted_at is null) = (deleted_by is null))
);
create index archive_items_list on public.archive_items (lab_id, created_at desc);
create index archive_items_study on public.archive_items (study_id);

-- source까지 외래 키로 묶어 내부 문서에는 파일 정보와 댓글이 저장되지 않게 한다.
create table public.item_versions (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null,
  item_id uuid not null,
  source public.item_source not null default 'upload' check (source = 'upload'),
  number int not null check (number > 0),
  storage_key text not null unique,
  file_name text not null,
  mime_type text not null,
  size bigint not null check (size between 0 and 52428800),
  change_note text,
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),
  unique (item_id, number),
  unique (item_id, id),
  foreign key (lab_id, item_id, source) references public.archive_items (lab_id, id, source),
  foreign key (lab_id, uploaded_by) references public.memberships (lab_id, user_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null,
  item_id uuid not null,
  source public.item_source not null check (source <> 'internal'),
  version_id uuid,
  author_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key (lab_id, item_id, source) references public.archive_items (lab_id, id, source),
  foreign key (item_id, version_id) references public.item_versions (item_id, id),
  foreign key (lab_id, author_id) references public.memberships (lab_id, user_id)
);
create index comments_item on public.comments (item_id, created_at);

-- 자료가 영구 삭제된 뒤에도 기록이 남도록 자료에는 외래 키를 걸지 않는다.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  lab_id uuid not null references public.labs (id),
  actor_id uuid not null,
  action text not null,
  item_id uuid,
  created_at timestamptz not null default now()
);
create index audit_logs_lab on public.audit_logs (lab_id, created_at desc);

-- 권한 검사 함수. private 스키마는 외부 API에 노출되지 않는다.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.is_active_member(target_lab uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.lab_id = target_lab and m.user_id = (select auth.uid()) and m.status = 'active')
$$;

create function private.is_study_member(target_study uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.study_members s
    join public.project_members p on p.project_id = s.project_id and p.user_id = s.user_id
    where s.study_id = target_study and s.user_id = (select auth.uid())
      and s.left_at is null and p.left_at is null)
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

alter table public.labs enable row level security;
alter table public.memberships enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.studies enable row level security;
alter table public.study_members enable row level security;
alter table public.archive_items enable row level security;
alter table public.item_versions enable row level security;
alter table public.comments enable row level security;
alter table public.audit_logs enable row level security;

create policy read_own_labs on public.labs for select to authenticated using (private.is_active_member(id));
create policy read_lab on public.memberships for select to authenticated using (private.is_active_member(lab_id));
create policy read_lab on public.projects for select to authenticated using (private.is_active_member(lab_id));
create policy read_lab on public.project_members for select to authenticated using (private.is_active_member(lab_id));
create policy read_lab on public.studies for select to authenticated using (private.is_active_member(lab_id));
create policy read_lab on public.study_members for select to authenticated using (private.is_active_member(lab_id));

create policy read_allowed on public.archive_items for select to authenticated using (
  private.is_active_member(lab_id) and (
    owner_id = (select auth.uid())
    or visibility = 'all'
    or (visibility = 'participants' and private.is_study_member(study_id))
  )
);
-- 아래 조회에도 archive_items의 정책이 적용되므로 자료를 볼 수 있는 사람에게만 보인다.
create policy read_with_item on public.item_versions for select to authenticated
  using (exists (select 1 from public.archive_items i where i.id = item_id));
create policy read_with_item on public.comments for select to authenticated
  using (exists (select 1 from public.archive_items i where i.id = item_id));
-- audit_logs에는 정책이 없으므로 앱 사용자는 읽을 수 없다.

-- Supabase 기본 설정이 새 테이블에 주는 권한을 거두고 필요한 것만 다시 준다.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
grant select on public.labs, public.memberships, public.projects, public.project_members, public.studies,
  public.study_members, public.archive_items, public.item_versions, public.comments to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- 비공개 저장소. storage.objects에 정책을 만들지 않아 서버가 발급한 주소로만 접근할 수 있다.
insert into storage.buckets (id, name, public, file_size_limit)
values ('archive', 'archive', false, 52428800);
