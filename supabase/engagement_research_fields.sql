-- ABM Engagement: extra research fields for firms and contacts, matching the team's research sheet.
-- Paste into the Supabase SQL editor and run once. Safe to re-run. Adds columns only, no data is removed.
begin;

alter table public.eng_firms
  add column if not exists bottom_line         text,
  add column if not exists locations           text,
  add column if not exists vacancies           text,
  add column if not exists expansion           text,
  add column if not exists offshore_evidence   text,
  add column if not exists offshore_staff      integer check (offshore_staff >= 0),
  add column if not exists outsourcing_status  text check (outsourcing_status in ('own_team','signals','in_house')),
  add column if not exists hiring_status       text check (hiring_status in ('active','light','unclear','none')),
  add column if not exists tax_leaders         text,
  add column if not exists cas_leaders         text,
  add column if not exists unknowns            text,
  add column if not exists suggested_next_step text;

alter table public.eng_firms drop constraint if exists eng_firms_kind_check;
alter table public.eng_firms add constraint eng_firms_kind_check check (kind in ('cpa_firm','pe_platform','other'));

alter table public.eng_contacts
  add column if not exists purpose      text check (purpose in ('sales_prospect','content_partner','both','existing_client','needs_research','low_priority','do_not_contact')),
  add column if not exists purpose_note text,
  add column if not exists flag         text;

commit;

notify pgrst, 'reload schema';
select 'Research fields are ready' as result;
