-- ABM Engagement: research, LinkedIn engagement, draft approval and reminders.
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.
-- Needs supabase/activity_log_migration.sql to have been run first (it has).

begin;

alter table public.profiles add column if not exists has_engagement boolean not null default false;

-- ── Who may use the module ──────────────────────────────────
create or replace function public.eng_member() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active and (has_engagement or role in ('manager','admin')));
$$;
create or replace function public.eng_manager() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active and role in ('manager','admin'));
$$;

-- ── Team: one row ───────────────────────────────────────────
create table if not exists public.eng_settings (
  id            integer primary key default 1 check (id = 1),
  approver_id   uuid references public.profiles(id) on delete set null,   -- the only person who can approve drafts
  engager_id    uuid references public.profiles(id) on delete set null,   -- LinkedIn engagement and drafts
  researcher_id uuid references public.profiles(id) on delete set null,   -- firm and contact research
  updated_at    timestamptz not null default now()
);

-- ── Firms: researched once, shared by all their contacts ────
create table if not exists public.eng_firms (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (trim(name) <> ''),
  website          text,
  linkedin_url     text,
  state            text,
  kind             text not null default 'cpa_firm' check (kind in ('cpa_firm','pe_platform')),
  size             text,
  ownership        text,
  practices        text,
  offshore         text not null default 'unknown' check (offshore in ('yes','no','unknown')),
  website_done_at  timestamptz,
  capacity_done_at timestamptz,
  people_done_at   timestamptz,
  notes            text,
  created_by       uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists eng_firms_name on public.eng_firms (lower(trim(name)));

-- ── Contacts ────────────────────────────────────────────────
create table if not exists public.eng_contacts (
  id                   uuid primary key default gen_random_uuid(),
  firm_id              uuid not null references public.eng_firms(id) on delete restrict,
  name                 text not null check (trim(name) <> ''),
  title                text,
  role_group           text not null default 'other' check (role_group in ('tax_leader','cas_leader','coo_mp','chro','operating_leader','pe_contact','other')),
  linkedin_url         text,
  email                text,
  phone                text,
  location             text,
  source_list          text,
  batch                integer check (batch > 0),
  priority             text not null default 'normal' check (priority in ('high','normal','low')),
  met_in_person        boolean not null default false,
  met_where            text,
  status               text not null default 'active' check (status in ('active','in_conversation','meeting_booked','on_hold','closed')),
  status_note          text,
  relationship_history text,
  intro_route          text,
  connection_status    text not null default 'not_checked' check (connection_status in ('not_checked','not_connected','request_sent','connected','declined')),
  request_sent_on      date,
  relationship_done_at timestamptz,
  activity_done_at     timestamptz,
  why_relevant         text,
  route                text check (route in ('introduction','follow_up','comment','resource_email','direct')),
  proposed_action      text,
  route_reason         text,
  next_action          text,
  next_action_date     date,
  next_owner_id        uuid references public.profiles(id) on delete set null,
  last_activity_at     timestamptz,
  created_by           uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- an action always has a date, and a date always has an action
  constraint eng_next_step_complete check ((nullif(trim(next_action), '') is null) = (next_action_date is null))
);
create unique index if not exists eng_contacts_email on public.eng_contacts (lower(email)) where email is not null;
create index if not exists eng_contacts_firm on public.eng_contacts (firm_id);
create index if not exists eng_contacts_due on public.eng_contacts (next_action_date);

-- ── Research findings, with source and date ─────────────────
create table if not exists public.eng_findings (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.eng_firms(id) on delete cascade,
  contact_id  uuid references public.eng_contacts(id) on delete cascade,
  topic       text not null check (topic in ('news','vacancy','acquisition','expansion','offshore','portfolio','post','article','other')),
  description text not null check (trim(description) <> ''),
  source_url  text,
  source_date date,
  confirmed   boolean not null default false,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  constraint eng_confirmed_needs_source check (not confirmed or nullif(trim(source_url), '') is not null)
);
create index if not exists eng_findings_firm on public.eng_findings (firm_id);

-- ── Content ideas ───────────────────────────────────────────
create table if not exists public.eng_ideas (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null default 'founder_post' check (kind in ('founder_post','theme','resource','podcast','joint_content','question')),
  title        text not null check (trim(title) <> ''),
  detail       text,
  theme        text,
  link         text,
  contact_id   uuid references public.eng_contacts(id) on delete set null,
  is_private   boolean not null default false,
  status       text not null default 'idea' check (status in ('idea','in_progress','done','dropped')),
  due_on       date,
  created_by   uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ── Drafts: nothing is posted before approval ───────────────
create table if not exists public.eng_drafts (
  id           uuid primary key default gen_random_uuid(),
  contact_id   uuid references public.eng_contacts(id) on delete cascade,
  idea_id      uuid references public.eng_ideas(id) on delete set null,
  kind         text not null check (kind in ('comment','connection_note','thank_you','message','intro_request','resource_email','founder_post')),
  title        text not null,
  body         text not null check (trim(body) <> ''),
  target_url   text,
  status       text not null default 'draft' check (status in ('draft','in_review','changes','approved','posted')),
  review_note  text,
  submitted_at timestamptz,
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  posted_at    timestamptz,
  created_by   uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint eng_draft_has_contact check (kind = 'founder_post' or contact_id is not null)
);
create index if not exists eng_drafts_status on public.eng_drafts (status);
create index if not exists eng_drafts_contact on public.eng_drafts (contact_id);

create or replace function public.eng_draft_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  approver uuid;
  text_changed boolean;
begin
  if uid is null then return new; end if;                       -- server-side maintenance only
  select approver_id into approver from eng_settings where id = 1;
  if tg_op = 'INSERT' then
    if new.status not in ('draft','in_review') then raise exception 'A new draft must be reviewed first'; end if;
    new.reviewed_by := null; new.reviewed_at := null; new.posted_at := null;
    new.submitted_at := case when new.status = 'in_review' then now() end;
    return new;
  end if;

  if old.status = 'posted' then raise exception 'This was already posted and cannot be changed'; end if;
  text_changed := (new.body, new.kind, new.target_url, new.contact_id) is distinct from (old.body, old.kind, old.target_url, old.contact_id);
  new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at; new.posted_at := old.posted_at; new.submitted_at := old.submitted_at;

  if new.status in ('approved','changes') and new.status is distinct from old.status then
    if uid is distinct from approver then raise exception 'Only the approver can approve a draft or ask for changes'; end if;
    if old.status <> 'in_review' then raise exception 'Send the draft for review first'; end if;
    new.reviewed_by := uid; new.reviewed_at := now();
  elsif new.status = 'posted' then
    if old.status <> 'approved' then raise exception 'This draft is not approved yet'; end if;
    if text_changed then raise exception 'Text changed after approval. Send it for review again'; end if;
    new.posted_at := now();
  elsif old.status = 'approved' and text_changed and uid is distinct from approver then
    new.status := 'draft'; new.reviewed_by := null; new.reviewed_at := null;   -- edited after approval: needs a new review
  end if;
  if new.status = 'in_review' and old.status <> 'in_review' then
    new.submitted_at := now(); new.reviewed_by := null; new.reviewed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists eng_draft_rules on public.eng_drafts;
create trigger eng_draft_rules before insert or update on public.eng_drafts for each row execute function public.eng_draft_rules();

-- ── History of what happened with each contact ──────────────
create table if not exists public.eng_touches (
  id          uuid primary key default gen_random_uuid(),
  contact_id  uuid not null references public.eng_contacts(id) on delete cascade,
  draft_id    uuid references public.eng_drafts(id) on delete set null,
  kind        text not null check (kind in ('comment','connection_note','accepted','declined','thank_you','message','intro_request','resource_email','founder_post','reply','meeting','note')),
  title       text not null,
  body        text,
  link        text,
  happened_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists eng_touches_contact on public.eng_touches (contact_id, created_at desc);

create or replace function public.eng_touch_contact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update eng_contacts set last_activity_at = now() where id = new.contact_id;
  return null;
end $$;
drop trigger if exists eng_touch_contact on public.eng_touches;
create trigger eng_touch_contact after insert on public.eng_touches for each row execute function public.eng_touch_contact();

-- ── Mark an approved draft as posted: history, connection and next reminder in one go ──
create or replace function public.eng_mark_posted(p_draft uuid, p_next text default null, p_next_date date default null) returns void
language plpgsql security invoker set search_path = public as $$
declare d eng_drafts; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  update eng_drafts set status = 'posted' where id = p_draft returning * into d;
  if d.id is null then raise exception 'Draft not found'; end if;
  if d.contact_id is null then return; end if;
  insert into eng_touches (contact_id, draft_id, kind, title, body, link) values (d.contact_id, d.id, d.kind, d.title, d.body, d.target_url);
  update eng_contacts set
    connection_status = case when d.kind = 'connection_note' and connection_status <> 'connected' then 'request_sent' else connection_status end,
    request_sent_on   = case when d.kind = 'connection_note' and connection_status <> 'connected' then today else request_sent_on end,
    next_action       = coalesce(nullif(trim(p_next), ''), next_action),
    next_action_date  = case when nullif(trim(p_next), '') is not null then coalesce(p_next_date, today + 3) else next_action_date end,
    next_owner_id     = case when nullif(trim(p_next), '') is not null then auth.uid() else next_owner_id end
  where id = d.contact_id;
end $$;

-- ── Warn when a person is also in the Account Pursuit cold emails ──
create or replace function public.eng_overlap() returns table (contact_id uuid, last_email_at timestamptz, waiting integer, stopped boolean)
language sql security definer stable set search_path = public as $$
  select c.id, max(a.last_touch_at),
    (select count(*)::int from abm_drafts d where d.contact_id = any(array_agg(a.id)) and d.status in ('pending_approval','approved')),
    bool_and(a.do_not_contact)
  from eng_contacts c join abm_contacts a
    on lower(trim(a.email)) = lower(trim(c.email))
    or nullif(regexp_replace(lower(split_part(a.linkedin_url, '?', 1)), '^.*linkedin\.com/in/|/+$', '', 'g'), '')
     = nullif(regexp_replace(lower(split_part(c.linkedin_url, '?', 1)), '^.*linkedin\.com/in/|/+$', '', 'g'), '')
  where public.eng_member()
  group by c.id;
$$;

create or replace function public.eng_team() returns table (id uuid, name text)
language sql security definer stable set search_path = public as $$
  select p.id, p.name from profiles p where public.eng_member() and p.is_active and p.has_engagement order by p.name;
$$;

-- ── updated_at ──────────────────────────────────────────────
do $$ declare t text; begin
  foreach t in array array['eng_settings','eng_firms','eng_contacts','eng_ideas','eng_drafts'] loop
    execute format('drop trigger if exists trg_updated_at on public.%I', t);
    execute format('create trigger trg_updated_at before update on public.%I for each row execute function public.handle_updated_at()', t);
  end loop;
end $$;

-- ── Access: one shared tracker for the module's members ─────
do $$ declare t text; begin
  foreach t in array array['eng_settings','eng_firms','eng_contacts','eng_findings','eng_ideas','eng_drafts','eng_touches'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists eng_read on public.%I', t);
    execute format('drop policy if exists eng_insert on public.%I', t);
    execute format('drop policy if exists eng_update on public.%I', t);
    execute format('drop policy if exists eng_delete on public.%I', t);
    execute format('create policy eng_read on public.%I for select using (public.eng_member())', t);
    if t = 'eng_settings' then
      execute format('create policy eng_update on public.%I for update using (public.eng_manager()) with check (public.eng_manager())', t);
    else
      execute format('create policy eng_insert on public.%I for insert with check (public.eng_member())', t);
      execute format('create policy eng_update on public.%I for update using (public.eng_member()) with check (public.eng_member())', t);
    end if;
  end loop;
end $$;
-- Deleting: managers can delete anything; others only their own findings, ideas and unposted drafts.
create policy eng_delete on public.eng_firms    for delete using (public.eng_manager());
create policy eng_delete on public.eng_contacts for delete using (public.eng_manager());
create policy eng_delete on public.eng_touches  for delete using (public.eng_manager());
create policy eng_delete on public.eng_findings for delete using (public.eng_manager() or (public.eng_member() and created_by = auth.uid()));
create policy eng_delete on public.eng_ideas    for delete using (public.eng_manager() or (public.eng_member() and created_by = auth.uid()));
create policy eng_delete on public.eng_drafts   for delete using (status <> 'posted' and (public.eng_manager() or (public.eng_member() and created_by = auth.uid())));

revoke all on function public.eng_mark_posted(uuid, text, date), public.eng_overlap(), public.eng_team() from public, anon;
grant execute on function public.eng_mark_posted(uuid, text, date), public.eng_overlap(), public.eng_team() to authenticated;

-- ── Team row ────────────────────────────────────────────────
-- Give people access on the Users & Access page, then choose the approver on the Progress page.
insert into public.eng_settings (id) values (1) on conflict (id) do nothing;

-- ── User activity page: record changes here too ─────────────
do $$ declare t record; begin
  if to_regprocedure('public.log_activity()') is null then return; end if;
  for t in select * from (values ('eng_firms','firm'), ('eng_contacts','contact'), ('eng_findings','research finding'), ('eng_ideas','content idea'),
    ('eng_drafts','draft'), ('eng_touches','contact history'), ('eng_settings','team settings')) as x(tbl, item) loop
    execute format('drop trigger if exists zz_activity_log on public.%I', t.tbl);
    execute format('create trigger zz_activity_log after insert or update or delete on public.%I for each row execute function public.log_activity(%L, %L)', t.tbl, 'ABM Engagement', t.item);
  end loop;
end $$;

commit;

select 'ABM Engagement is ready' as result, (select count(*) from public.profiles where has_engagement) as people_with_access;
