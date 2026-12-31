-- Permissions inside a module, switched on per person in Admin > Users & Access.
-- Managers and admins always have all of them. For everyone else the module must be on too.
-- Also: Account Pursuit settings, offer text and templates can be read only by people with that module.
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.

begin;

-- 1. The switches. The first run keeps today's access: Marketing people (not sales reps) already manage missions.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'permissions') then
    alter table public.profiles add column permissions text[] not null default '{}';
    update public.profiles set permissions = array['advocacy.manage']
      where has_marketing and has_advocacy and coalesce(role, '') not in ('manager','admin','telecaller');
  end if;
end $$;

-- 2. One function answers "may this person use the module?" and "may this person manage it?"
create or replace function public.module_access(p_module text, p_manage boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = auth.uid() and p.is_active and case p_module
    when 'ms_social'       then p.has_ms_social and (not p_manage or p.role in ('manager','admin') or 'ms_social.review' = any(p.permissions))
    when 'advocacy'        then p.role in ('manager','admin') or (p.has_advocacy and (not p_manage or 'advocacy.manage' = any(p.permissions)))
    when 'engagement'      then p.role in ('manager','admin') or (p.has_engagement and (not p_manage or 'engagement.activity' = any(p.permissions)))
    when 'account_pursuit' then p.role in ('manager','admin') or (p.has_account_pursuit and not p_manage)
    else false end)
$$;
revoke all on function public.module_access(text, boolean) from public, anon;
grant execute on function public.module_access(text, boolean) to authenticated;

-- 3. ABM Engagement team activity: people with the permission read that module's part of the log, nothing else.
drop policy if exists activity_log_read_engagement on public.activity_log;
create policy activity_log_read_engagement on public.activity_log for select to authenticated
  using (module = 'ABM Engagement' and (select public.module_access('engagement', true)));

-- 4. Account Pursuit: reading needs the module. Changing the settings and offer text stays with managers.
drop policy if exists "abm_agent_settings read" on public.abm_agent_settings;
create policy "abm_agent_settings read" on public.abm_agent_settings for select to authenticated using ((select public.module_access('account_pursuit', false)));
drop policy if exists "abm_offer read" on public.abm_offer_context;
create policy "abm_offer read" on public.abm_offer_context for select to authenticated using ((select public.module_access('account_pursuit', false)));
drop policy if exists "abm_templates read" on public.abm_message_templates;
create policy "abm_templates read" on public.abm_message_templates for select to authenticated using ((select public.module_access('account_pursuit', false)));
drop policy if exists "abm_templates manage" on public.abm_message_templates;
create policy "abm_templates manage" on public.abm_message_templates for all to authenticated
  using ((select public.module_access('account_pursuit', true)) or (created_by = auth.uid() and (select public.module_access('account_pursuit', false))))
  with check ((select public.module_access('account_pursuit', true)) or (created_by = auth.uid() and (select public.module_access('account_pursuit', false))));

commit;

select 'Permissions are ready' as result,
       (select string_agg(name, ', ' order by name) from public.profiles where 'advocacy.manage' = any(permissions)) as extra_mission_managers;
