# n8n workflows

- `job-alerts-to-supabase.json`: saves each job in labelled LinkedIn alert emails to `public.job_alerts`, once per job.
- `job-alerts-error-handler.json`: emails an alert when the workflow above fails.
- [Test-to-live note](test-to-live.md)

The table and the `n8n_ingest` role come from `supabase/migrations/`.

After importing: reselect the Gmail label, both credentials and the error workflow, and replace `REPLACE_WITH_USER_ID` and `REPLACE_WITH_ALERT_EMAIL`. Never commit an export with pinned data, email addresses or keys.
