-- Finsmart Projects: collaborators (followers) on tasks, like Asana
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.

create table if not exists pms_task_followers (
  task_id uuid not null references pms_tasks(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  added_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);
create index if not exists pms_task_followers_user_idx on pms_task_followers(user_id);

alter table pms_task_followers enable row level security;
drop policy if exists pms_task_followers_all on pms_task_followers;
create policy pms_task_followers_all on pms_task_followers for all using (pms_has_access()) with check (pms_has_access());

-- Existing tasks: the creator and the assignee become collaborators
insert into pms_task_followers (task_id, user_id)
  select id, creator_id from pms_tasks where creator_id is not null
  on conflict do nothing;
insert into pms_task_followers (task_id, user_id)
  select id, assignee_id from pms_tasks where assignee_id is not null
  on conflict do nothing;
