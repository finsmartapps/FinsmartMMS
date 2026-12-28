-- Activity tracker: who did what, in every module.
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.
-- Changes are recorded by the database itself, so no screen can forget to log.
-- Automations (no signed-in person) are not logged here; they have their own Automations page.

-- 1. One row per action. The person's name is stored too, so history survives if the user is removed.
create table if not exists public.activity_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid not null,
  user_name text not null default '',
  kind text not null check (kind in ('login','logout','visit','create','update','complete','delete')),
  module text not null,
  item_type text,
  item_id text,
  label text,
  context text,
  changes jsonb,
  path text
);
create index if not exists activity_log_at on public.activity_log (at desc);
create index if not exists activity_log_user_at on public.activity_log (user_id, at desc);

-- 2. Only active managers and admins can read. Nobody can add, edit or delete rows directly.
alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;
drop policy if exists activity_log_read on public.activity_log;
create policy activity_log_read on public.activity_log for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.role in ('manager','admin')));

-- 3. Records one database change. Arguments: module, item name.
create or replace function public.log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid;
  n jsonb; o jsonb; r jsonb;
  k text; v_kind text; v_label text; v_context text;
  diff jsonb := '{}'::jsonb;
  -- bookkeeping columns, bulky columns and secrets that never belong in the log
  skip text[] := array['id','created_at','updated_at','updated_by','position','completed_at','posted_at','reviewed_at','approved_at','approved_by',
    'last_activity_at','stage_changed_at','last_touch_at','touch_count','last_mail_check','approval_token','images','image_options','selected_images',
    'qa_notes','qa_score','rfc_message_id','sites_checked_at','sitemap_baselined'];
begin
  begin
    uid := auth.uid();
    -- no signed-in person = automation; depth > 1 = side effect of another change
    if uid is null or pg_trigger_depth() > 1 then return null; end if;

    if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
    if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
    r := coalesce(n, o);

    -- things removed together with their parent (a project's tasks, a task's comments) are part of that one delete
    if tg_op = 'DELETE' then
      if (r->>'project_id' is not null and not exists (select 1 from pms_projects where id = (r->>'project_id')::uuid))
        or (r->>'task_id' is not null and not exists (select 1 from pms_tasks where id = (r->>'task_id')::uuid))
        or (tg_table_name = 'pms_tasks' and r->>'parent_id' is not null and not exists (select 1 from pms_tasks where id = (r->>'parent_id')::uuid))
      then return null; end if;
      if tg_table_name in ('abm_contacts','abm_drafts','abm_messages') then
        if r->>'account_id' is not null and not exists (select 1 from abm_accounts where id = (r->>'account_id')::uuid) then return null; end if;
      elsif tg_table_name = 'advocacy_completions' then
        if not exists (select 1 from advocacy_missions where id = (r->>'mission_id')::uuid) then return null; end if;
      end if;
    end if;

    v_kind := case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end;

    if tg_op = 'UPDATE' then
      for k in select jsonb_object_keys(n) loop
        if k <> all(skip) and n->k is distinct from o->k then
          diff := diff || jsonb_build_object(k, jsonb_build_array(left(o->>k, 200), left(n->>k, 200)));
        end if;
      end loop;
      if diff = '{}'::jsonb then return null; end if;
      -- tasks left without a section because that section was deleted
      if tg_table_name = 'pms_tasks' and diff - 'section_id' = '{}'::jsonb and n->>'section_id' is null then return null; end if;
      if tg_table_name = 'pms_tasks' and diff ? 'completed' and (n->>'completed')::boolean then v_kind := 'complete'; end if;
    end if;

    -- people added automatically when a task is created, assigned or commented on are not a separate action
    if tg_table_name = 'pms_task_followers' then
      if tg_op = 'INSERT' and (r->>'user_id' = uid::text or exists (
        select 1 from pms_tasks t where t.id = (r->>'task_id')::uuid
          and (t.assignee_id::text = r->>'user_id' or t.created_at > now() - interval '10 seconds'))) then return null; end if;
      select name into v_label from profiles where id = (r->>'user_id')::uuid;
      select title into v_context from pms_tasks where id = (r->>'task_id')::uuid;
    elsif tg_table_name = 'pms_comments' then
      v_label := r->>'body';
      select title into v_context from pms_tasks where id = (r->>'task_id')::uuid;
    elsif tg_table_name = 'advocacy_completions' then
      select title into v_label from advocacy_missions where id = (r->>'mission_id')::uuid;
    elsif tg_table_name in ('abm_drafts','abm_messages') then
      select nullif(trim(concat_ws(' ', first_name, last_name)), '') into v_label from abm_contacts where id = (r->>'contact_id')::uuid;
      select name into v_context from abm_accounts where id = (r->>'account_id')::uuid;
    else
      v_label := coalesce(nullif(r->>'title',''), nullif(r->>'name',''), nullif(r->>'caption',''),
        nullif(trim(concat_ws(' ', r->>'first_name', r->>'last_name')), ''), nullif(r->>'company_name',''),
        nullif(r->>'description',''), nullif(r->>'question',''), nullif(r->>'module',''), nullif(r->>'label',''),
        nullif(r->>'month',''), nullif(r->>'week_start',''), nullif(r->>'post_date',''), nullif(r->>'type',''));
      if r->>'project_id' is not null then select name into v_context from pms_projects where id = (r->>'project_id')::uuid;
      elsif tg_table_name = 'abm_contacts' then select name into v_context from abm_accounts where id = (r->>'account_id')::uuid;
      elsif r->>'company_name' is not null and v_label is distinct from r->>'company_name' then v_context := r->>'company_name';
      end if;
    end if;

    insert into activity_log (user_id, user_name, kind, module, item_type, item_id, label, context, changes)
    values (uid, coalesce((select name from profiles where id = uid), ''), v_kind, tg_argv[0], tg_argv[1],
      coalesce(r->>'id', r->>'task_id'), left(v_label, 160), left(v_context, 120), nullif(diff, '{}'::jsonb));
  exception when others then
    null;  -- logging must never block someone's work
  end;
  return null;
end $$;

-- 4. Watch every table people edit (tables that do not exist are skipped)
do $$
declare t record;
begin
  for t in select * from (values
    ('pms_projects','Projects','project'), ('pms_sections','Projects','section'), ('pms_tasks','Projects','task'),
    ('pms_comments','Projects','comment'), ('pms_task_followers','Projects','collaborator'), ('pms_social_posts','Projects','social media post'),
    ('meetings','Sales','meeting'),
    ('leads','Marketing','lead'), ('marketing_settings','Marketing','marketing settings'), ('monthly_actuals','Marketing','monthly review'),
    ('weekly_actuals','Marketing','weekly review'), ('channels','Marketing','channel target'), ('segments','Marketing','segment target'),
    ('plan_events','Marketing','planned event'), ('aiv_questions','Marketing','AI visibility question'), ('aiv_runs','Marketing','AI visibility check'),
    ('abm_accounts','Account Pursuit','account'), ('abm_contacts','Account Pursuit','contact'), ('abm_drafts','Account Pursuit','email draft'),
    ('abm_messages','Account Pursuit','message'), ('abm_agent_settings','Account Pursuit','agent settings'),
    ('wms_items','Warehouse','item'), ('wms_events','Warehouse','event'), ('wms_shipments','Warehouse','shipment'),
    ('advocacy_missions','Advocacy','mission'), ('advocacy_completions','Advocacy','mission completion'),
    ('ms_social_posts','MS Social','post'),
    ('profiles','Admin','user'), ('role_permissions','Admin','role permission')
  ) as x(tbl, module, item) loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop trigger if exists zz_activity_log on public.%I', t.tbl);
      execute format('create trigger zz_activity_log after insert or update or delete on public.%I for each row execute function public.log_activity(%L, %L)', t.tbl, t.module, t.item);
    end if;
  end loop;
end $$;

-- 5. Sign-ins, sign-outs and page opens, sent by the app. Always recorded as the signed-in person.
create or replace function public.log_visit(p_kind text, p_module text default 'App', p_path text default null) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_kind not in ('login','logout','visit') then return; end if;
  -- the same page again within 5 minutes counts once
  if p_kind = 'visit' and exists (select 1 from activity_log where user_id = uid and kind = 'visit' and path = left(p_path, 200) and at > now() - interval '5 minutes') then return; end if;
  insert into activity_log (user_id, user_name, kind, module, path)
  values (uid, coalesce((select name from profiles where id = uid), ''), p_kind, left(coalesce(p_module, 'App'), 40), left(p_path, 200));
end $$;

-- 6. User admin actions that do not touch a watched table (password reset, removing a user). Managers and admins only.
create or replace function public.log_admin_action(p_kind text, p_item text, p_label text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if p_kind not in ('update','delete') or not exists (select 1 from profiles where id = uid and is_active and role in ('manager','admin')) then return; end if;
  insert into activity_log (user_id, user_name, kind, module, item_type, label)
  values (uid, coalesce((select name from profiles where id = uid), ''), p_kind, 'Admin', left(p_item, 60), left(p_label, 160));
end $$;

-- 7. Totals per person for the page (runs with the reader's own rights, so the rule in step 2 applies)
create or replace function public.activity_summary(p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, last_at timestamptz, logins bigint, visits bigint, created bigint, updated bigint, completed bigint, deleted bigint)
language sql stable set search_path = public as $$
  select a.user_id, max(a.at),
    count(*) filter (where kind = 'login'), count(*) filter (where kind = 'visit'), count(*) filter (where kind = 'create'),
    count(*) filter (where kind = 'update'), count(*) filter (where kind = 'complete'), count(*) filter (where kind = 'delete')
  from activity_log a where a.at >= p_from and a.at < p_to group by a.user_id
$$;

revoke all on function public.log_visit(text, text, text) from public, anon;
revoke all on function public.log_admin_action(text, text, text) from public, anon;
revoke all on function public.activity_summary(timestamptz, timestamptz) from public, anon;
grant execute on function public.log_visit(text, text, text), public.log_admin_action(text, text, text), public.activity_summary(timestamptz, timestamptz) to authenticated;
notify pgrst, 'reload schema';
