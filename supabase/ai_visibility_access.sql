-- Access to the AI Visibility tool on its own, without the rest of Marketing.
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.

begin;

alter table public.profiles add column if not exists has_ai_visibility boolean not null default false;

-- Marketing users keep the access they have today. Only this tool's tables use this function:
-- has_marketing_access() stays as it is, because HubSpot meetings use it too.
create or replace function public.has_ai_visibility_access()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active and (has_marketing or has_ai_visibility))
$$;

do $$
declare t text;
begin
  foreach t in array array['aiv_brands','aiv_questions','aiv_runs','aiv_answers','aiv_pages','aiv_readiness','aiv_gsc_pages','aiv_gsc_queries','aiv_suggestions']
  loop
    execute format('drop policy if exists "%s marketing" on public.%I', t, t);
    execute format('create policy "%s marketing" on public.%I for all using (public.has_ai_visibility_access()) with check (public.has_ai_visibility_access())', t, t);
  end loop;
end $$;

commit;

select 'AI Visibility access is ready' as result;
