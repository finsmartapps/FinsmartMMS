-- Automation run log: every scheduled job writes one row per run, the Automations page (managers) reads it.
create table if not exists public.automation_runs (
  id bigserial primary key,
  job text not null,
  status text not null check (status in ('ok', 'failed', 'skipped')),
  message text,
  duration_ms integer,
  ran_at timestamptz not null default now()
);
create index if not exists automation_runs_job_ran_at on public.automation_runs (job, ran_at desc);

alter table public.automation_runs enable row level security;

-- Managers and admins can read; only the server (service role) writes.
drop policy if exists automation_runs_read on public.automation_runs;
create policy automation_runs_read on public.automation_runs for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('manager', 'admin')));
