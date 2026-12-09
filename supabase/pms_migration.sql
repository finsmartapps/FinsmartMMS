-- Finsmart Projects (PMS) - lives at /pms, same Supabase project, all tables prefixed pms_
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.

-- 1. Access flag on profiles (same pattern as the other module flags)
alter table profiles add column if not exists has_pms boolean not null default false;
update profiles set has_pms = true where role = 'admin';

-- 2. Helper functions (security definer so RLS on profiles does not get in the way)
create or replace function pms_has_access() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active and has_pms)
$$;

create or replace function pms_team()
returns table (id uuid, name text, email text)
language sql security definer stable set search_path = public as $$
  select p.id, p.name, p.email from profiles p
  where p.has_pms and p.is_active and pms_has_access()
  order by p.name
$$;

-- 3. Tables
create table if not exists pms_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  color text not null default '#DC2626',
  status text not null default 'on_track' check (status in ('on_track','at_risk','off_track','on_hold','complete')),
  owner_id uuid references profiles(id) on delete set null,
  start_date date,
  due_date date,
  is_archived boolean not null default false,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists pms_sections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references pms_projects(id) on delete cascade,
  name text not null,
  position double precision not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists pms_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references pms_projects(id) on delete cascade,
  section_id uuid references pms_sections(id) on delete set null,
  parent_id uuid references pms_tasks(id) on delete cascade,
  title text not null,
  description text,
  assignee_id uuid references profiles(id) on delete set null,
  creator_id uuid references profiles(id) on delete set null,
  start_date date,
  due_date date,
  priority text check (priority in ('low','medium','high')),
  completed boolean not null default false,
  completed_at timestamptz,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists pms_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references pms_tasks(id) on delete cascade,
  author_id uuid references profiles(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists pms_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  task_id uuid references pms_tasks(id) on delete cascade,
  type text not null check (type in ('assigned','comment','mention','due_soon')),
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists pms_tasks_project_idx on pms_tasks(project_id);
create index if not exists pms_tasks_assignee_idx on pms_tasks(assignee_id);
create index if not exists pms_tasks_parent_idx on pms_tasks(parent_id);
create index if not exists pms_tasks_due_idx on pms_tasks(due_date);
create index if not exists pms_sections_project_idx on pms_sections(project_id);
create index if not exists pms_comments_task_idx on pms_comments(task_id);
create index if not exists pms_notifications_user_idx on pms_notifications(user_id, is_read);

-- 4. updated_at triggers
create or replace function pms_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists pms_projects_touch on pms_projects;
create trigger pms_projects_touch before update on pms_projects for each row execute function pms_touch();
drop trigger if exists pms_tasks_touch on pms_tasks;
create trigger pms_tasks_touch before update on pms_tasks for each row execute function pms_touch();

-- 5. Row level security: any active PMS user can work in the shared workspace;
--    notifications are private to the person they are for.
alter table pms_projects enable row level security;
alter table pms_sections enable row level security;
alter table pms_tasks enable row level security;
alter table pms_comments enable row level security;
alter table pms_notifications enable row level security;

drop policy if exists pms_projects_all on pms_projects;
create policy pms_projects_all on pms_projects for all using (pms_has_access()) with check (pms_has_access());
drop policy if exists pms_sections_all on pms_sections;
create policy pms_sections_all on pms_sections for all using (pms_has_access()) with check (pms_has_access());
drop policy if exists pms_tasks_all on pms_tasks;
create policy pms_tasks_all on pms_tasks for all using (pms_has_access()) with check (pms_has_access());
drop policy if exists pms_comments_all on pms_comments;
create policy pms_comments_all on pms_comments for all using (pms_has_access()) with check (pms_has_access());

drop policy if exists pms_notif_read on pms_notifications;
create policy pms_notif_read on pms_notifications for select using (pms_has_access() and user_id = auth.uid());
drop policy if exists pms_notif_update on pms_notifications;
create policy pms_notif_update on pms_notifications for update using (pms_has_access() and user_id = auth.uid());
drop policy if exists pms_notif_delete on pms_notifications;
create policy pms_notif_delete on pms_notifications for delete using (pms_has_access() and user_id = auth.uid());
drop policy if exists pms_notif_insert on pms_notifications;
create policy pms_notif_insert on pms_notifications for insert with check (pms_has_access());
