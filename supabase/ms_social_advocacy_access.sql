-- MS Social: people with the module see and edit their own posts; managers see, edit and review all of them.
-- Advocacy: people with the module see missions and points and record their own completions;
--           managers and Marketing create and edit missions.
-- These are the same rules the screens already follow. Approval links keep working (they use the server key).
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run. No data is changed.

begin;

create or replace function public.module_access(p_module text, p_manage boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = auth.uid() and p.is_active and case
    when p_module = 'ms_social' then p.has_ms_social and (not p_manage or p.role in ('manager','admin'))
    when p_module = 'advocacy'  then p.role in ('manager','admin') or p.has_marketing or (not p_manage and p.has_advocacy)
    else false end)
$$;
revoke all on function public.module_access(text, boolean) from public, anon;
grant execute on function public.module_access(text, boolean) to authenticated;

-- Remove every existing rule on these tables, so no older rule can keep them open.
do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in ('ms_social_posts','advocacy_missions','advocacy_completions') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.ms_social_posts      enable row level security;
alter table public.advocacy_missions    enable row level security;
alter table public.advocacy_completions enable row level security;

-- MS Social posts
create policy "posts read" on public.ms_social_posts for select to authenticated
  using ((select public.module_access('ms_social', true)) or (created_by = auth.uid() and (select public.module_access('ms_social', false))));
create policy "posts add" on public.ms_social_posts for insert to authenticated
  with check (created_by = auth.uid() and (select public.module_access('ms_social', false)) and (status = 'pending' or (select public.module_access('ms_social', true))));
-- Authors change only posts that are not approved, and cannot approve them.
create policy "posts change" on public.ms_social_posts for update to authenticated
  using ((select public.module_access('ms_social', true)) or (created_by = auth.uid() and status in ('pending','rejected') and (select public.module_access('ms_social', false))))
  with check ((select public.module_access('ms_social', true)) or (created_by = auth.uid() and status = 'pending' and (select public.module_access('ms_social', false))));
create policy "posts remove" on public.ms_social_posts for delete to authenticated
  using ((select public.module_access('ms_social', true)) or (created_by = auth.uid() and status in ('pending','rejected') and (select public.module_access('ms_social', false))));

-- Advocacy missions
create policy "missions read" on public.advocacy_missions for select to authenticated using ((select public.module_access('advocacy', false)));
create policy "missions manage" on public.advocacy_missions for all to authenticated
  using ((select public.module_access('advocacy', true))) with check ((select public.module_access('advocacy', true)));

-- Advocacy completions: the leaderboard shows everyone's points; each person records only their own.
create policy "completions read" on public.advocacy_completions for select to authenticated using ((select public.module_access('advocacy', false)));
create policy "completions add own" on public.advocacy_completions for insert to authenticated
  with check (user_id = auth.uid() and (select public.module_access('advocacy', false)));

commit;

select 'MS Social and Advocacy are limited' as result,
       (select count(*) from public.profiles where is_active and has_ms_social) as ms_social_people,
       (select count(*) from public.profiles where is_active and (has_advocacy or has_marketing or role in ('manager','admin'))) as advocacy_people;
