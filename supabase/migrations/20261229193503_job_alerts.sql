-- Inbox for the n8n job-alert workflow
create table public.job_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  gmail_message_id text not null,
  sender text,
  subject text,
  received_at timestamptz,
  link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, gmail_message_id)
);

alter table public.job_alerts enable row level security;

-- Signed-in users can reach only their own rows
create policy job_alerts_owner on public.job_alerts
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- n8n's role: read and add rows in this table only.
-- No password here: set it by hand after applying.
create role n8n_ingest with login;
grant usage on schema public to n8n_ingest;
grant select, insert on public.job_alerts to n8n_ingest;

create policy job_alerts_n8n_read on public.job_alerts
  for select to n8n_ingest using (true);
create policy job_alerts_n8n_add on public.job_alerts
  for insert to n8n_ingest with check (true);
