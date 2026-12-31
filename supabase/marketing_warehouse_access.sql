-- Marketing setup and numbers: only active people with the Marketing module.
-- Warehouse items, events and shipments: only active people with the Warehouse module.
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run. No data is changed.

begin;

do $$
declare t record; p record; rule text;
begin
  for t in select * from (values
    ('marketing_settings','has_marketing'), ('segments','has_marketing'), ('channels','has_marketing'),
    ('plan_events','has_marketing'), ('weekly_actuals','has_marketing'), ('monthly_actuals','has_marketing'),
    ('wms_items','has_warehouse'), ('wms_events','has_warehouse'), ('wms_shipments','has_warehouse')) as x(tbl, flag)
  loop
    execute format('alter table public.%I enable row level security', t.tbl);
    -- Remove every existing rule on the table, so no older rule can keep it open.
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t.tbl loop
      execute format('drop policy %I on public.%I', p.policyname, t.tbl);
    end loop;
    rule := format('exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.%I)', t.flag);
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)', t.tbl || ' module access', t.tbl, rule, rule);
  end loop;
end $$;

commit;

select 'Marketing setup and Warehouse are limited' as result,
       (select count(*) from public.profiles where is_active and has_marketing) as marketing_people,
       (select count(*) from public.profiles where is_active and has_warehouse) as warehouse_people;
