-- ABM Engagement connector: a Claude connection can reach ABM Engagement and nothing else.
-- Paste this whole file into the Supabase SQL editor and run it. Safe to re-run. Nothing changes for people using the app.
-- Run it again after adding new tables, so they are covered too.
begin;

-- True only when the request comes from a connected app such as Claude. Normal app sign-ins have no client_id.
create or replace function public.via_connector() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt() ->> 'client_id', '') <> '';
$$;
revoke all on function public.via_connector() from public;
grant execute on function public.via_connector() to anon, authenticated, service_role;

-- 1. Every table outside ABM Engagement is closed to connected apps. These rules only take access away, they never give any.
do $$ declare t text; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') and c.relrowsecurity
    and c.relname not in ('profiles','eng_settings','eng_firms','eng_contacts','eng_findings','eng_ideas','eng_drafts','eng_touches') loop
    execute format('drop policy if exists connector_closed on public.%I', t);
    execute format('create policy connector_closed on public.%I as restrictive for all to authenticated using ((select not public.via_connector())) with check ((select not public.via_connector()))', t);
  end loop;
end $$;

-- 2. Profiles: a connected app sees only the signed-in person's own profile and changes none.
drop policy if exists connector_read on public.profiles;
drop policy if exists connector_insert on public.profiles;
drop policy if exists connector_update on public.profiles;
drop policy if exists connector_delete on public.profiles;
create policy connector_read   on public.profiles as restrictive for select to authenticated using ((select not public.via_connector()) or id = (select auth.uid()));
create policy connector_insert on public.profiles as restrictive for insert to authenticated with check ((select not public.via_connector()));
create policy connector_update on public.profiles as restrictive for update to authenticated using ((select not public.via_connector()));
create policy connector_delete on public.profiles as restrictive for delete to authenticated using ((select not public.via_connector()));

-- 3. ABM Engagement: no deleting, no team settings and no approving through a connected app.
do $$ declare t text; begin
  foreach t in array array['eng_settings','eng_firms','eng_contacts','eng_findings','eng_ideas','eng_drafts','eng_touches'] loop
    execute format('drop policy if exists connector_delete on public.%I', t);
    execute format('create policy connector_delete on public.%I as restrictive for delete to authenticated using ((select not public.via_connector()))', t);
  end loop;
end $$;
drop policy if exists connector_update on public.eng_settings;
create policy connector_update on public.eng_settings as restrictive for update to authenticated using ((select not public.via_connector()));
drop policy if exists connector_no_approval on public.eng_drafts;
create policy connector_no_approval on public.eng_drafts as restrictive for update to authenticated using (true) with check ((select not public.via_connector()) or status <> 'approved');

-- 4. The Projects team list is read through a function, so it is closed there.
create or replace function public.pms_has_access() returns boolean
language sql security definer stable set search_path = public as $$
  select not public.via_connector() and exists (select 1 from profiles where id = auth.uid() and is_active and has_pms)
$$;

-- 5. Uploaded files.
do $$ begin
  drop policy if exists connector_closed on storage.objects;
  create policy connector_closed on storage.objects as restrictive for all to authenticated using ((select not public.via_connector())) with check ((select not public.via_connector()));
exception when insufficient_privilege then raise notice 'File storage rule was skipped';
end $$;

commit;

select 'Connector limits are ready' as result,
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'connector_closed') as closed_tables,
  exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'connector_closed') as files_closed,
  (select coalesce(string_agg(relname, ', '), 'none') from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p') and not relrowsecurity) as tables_without_rules;
