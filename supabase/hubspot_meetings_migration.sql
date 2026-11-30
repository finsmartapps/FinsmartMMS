-- HubSpot completed meetings (snapshot), shown next to MMS meetings on Marketing > Leads.
create table if not exists public.hubspot_meetings (
  id            text primary key,          -- HubSpot meeting id
  owner_key     text not null,             -- piyush | maanoj | nathan
  meeting_date  date not null,
  title         text,
  contact_name  text,
  contact_email text,
  company       text,
  outcome       text default 'COMPLETED',
  synced_at     timestamptz default now()
);

create index if not exists hubspot_meetings_owner_date on public.hubspot_meetings (owner_key, meeting_date);

alter table public.hubspot_meetings enable row level security;

drop policy if exists "marketing can read hubspot meetings" on public.hubspot_meetings;
create policy "marketing can read hubspot meetings"
  on public.hubspot_meetings for select
  using (public.has_marketing_access());
