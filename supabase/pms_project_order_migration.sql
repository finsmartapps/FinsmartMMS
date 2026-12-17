-- Finsmart Projects: each person can reorder their own sidebar (projects and social media channels)
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.
create table if not exists pms_project_order (
  user_id uuid not null references profiles(id) on delete cascade,
  project_id uuid not null references pms_projects(id) on delete cascade,
  position int not null default 0,
  primary key (user_id, project_id)
);
alter table pms_project_order enable row level security;
drop policy if exists pms_project_order_own on pms_project_order;
create policy pms_project_order_own on pms_project_order for all
  using (pms_has_access() and user_id = auth.uid())
  with check (pms_has_access() and user_id = auth.uid());
