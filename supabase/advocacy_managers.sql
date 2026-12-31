-- Advocacy missions: managers, admins and the Marketing team create and edit them.
-- Sales reps (telecaller role) who also have Marketing can only see and complete missions.
-- Run after supabase/ms_social_advocacy_access.sql. Paste this whole file into the Supabase SQL editor and run it once.
-- Safe to re-run. No data is changed.

create or replace function public.module_access(p_module text, p_manage boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = auth.uid() and p.is_active and case
    when p_module = 'ms_social' then p.has_ms_social and (not p_manage or p.role in ('manager','admin'))
    when p_module = 'advocacy'  then p.role in ('manager','admin') or (p.has_marketing and p.role is distinct from 'telecaller') or (not p_manage and (p.has_advocacy or p.has_marketing))
    else false end)
$$;

select 'Mission managers updated' as result,
       (select string_agg(name, ', ' order by name) from public.profiles
        where is_active and (role in ('manager','admin') or (has_marketing and role is distinct from 'telecaller'))) as can_manage_missions;
