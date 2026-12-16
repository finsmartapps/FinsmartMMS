-- Finsmart Projects: Social Media content calendars (LinkedIn, Instagram, Facebook ...)
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.
-- Run supabase/pms_migration.sql first (it already has been).

-- 1. A project can be a normal project or a social media channel
alter table pms_projects add column if not exists kind text not null default 'project' check (kind in ('project','social'));

-- 2. One row per planned post
create table if not exists pms_social_posts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references pms_projects(id) on delete cascade,
  post_date date not null,
  caption text not null default '',
  image_url text,
  status text not null default 'idea' check (status in ('idea','draft','review','approved','scheduled','posted')),
  post_type text check (post_type in ('image','carousel','video','text','reel','story')),
  owner_id uuid references profiles(id) on delete set null,
  post_url text,
  posted_at timestamptz,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pms_social_posts_project_idx on pms_social_posts(project_id, post_date);

drop trigger if exists pms_social_posts_touch on pms_social_posts;
create trigger pms_social_posts_touch before update on pms_social_posts for each row execute function pms_touch();

-- 3. Same access rule as the rest of Projects
alter table pms_social_posts enable row level security;
drop policy if exists pms_social_posts_all on pms_social_posts;
create policy pms_social_posts_all on pms_social_posts for all using (pms_has_access()) with check (pms_has_access());
