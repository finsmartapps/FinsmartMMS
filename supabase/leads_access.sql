-- Leads: only active people with the Marketing module can read, add, change or delete them.
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run. No lead is changed.

begin;

alter table public.leads enable row level security;

-- Remove every existing rule on this table, so no older rule can keep it open.
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'leads' loop
    execute format('drop policy %I on public.leads', p.policyname);
  end loop;
end $$;

create policy "leads marketing" on public.leads for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.has_marketing))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.has_marketing));

commit;

select 'Leads are limited to Marketing' as result,
       (select count(*) from public.leads) as leads,
       (select count(*) from public.profiles where is_active and has_marketing) as people_with_access;
