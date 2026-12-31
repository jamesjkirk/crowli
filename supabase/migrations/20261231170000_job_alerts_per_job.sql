-- One row per job instead of one row per alert email.
-- A job seen in several alerts is stored once per user.
alter table public.job_alerts
  add column job_id text,
  add column title text,
  add column company text,
  add column location text;

alter table public.job_alerts
  drop constraint job_alerts_user_id_gmail_message_id_key;

-- Give existing rows their job ID. Repeats of a job keep a null ID, so nothing is deleted.
with ranked as (
  select id,
         substring(link from '/jobs/view/([0-9]+)') as jid,
         row_number() over (
           partition by user_id, substring(link from '/jobs/view/([0-9]+)')
           order by created_at, id
         ) as n
  from public.job_alerts
)
update public.job_alerts a
set job_id = ranked.jid
from ranked
where a.id = ranked.id and ranked.n = 1 and ranked.jid is not null;

alter table public.job_alerts
  add constraint job_alerts_user_job_key unique (user_id, job_id);

-- Emails with no recognisable job are still stored once.
create unique index job_alerts_user_message_no_job_key
  on public.job_alerts (user_id, gmail_message_id)
  where job_id is null;
