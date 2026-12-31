# Moving an n8n workflow from test to live by hand

**Status:** draft. It comes from building one workflow and reading its export. I have not yet rehearsed a full promotion, so the "I expect" points below are untested.

## Context

The workflow reads labelled job alerts from Gmail and saves them to Supabase. n8n's built-in environments and Git source control need an Enterprise plan on n8n Cloud, so on a trial, promotion is manual.

## What is awkward

**The database and the workflow move differently.** The table, role and policies are a migration file that can be applied to another Supabase project with one command. The workflow is a JSON download that has to be imported and then edited.

**The export holds values that belong to one environment.**

| Value in the export | What I expect to do in live |
|---|---|
| Gmail label ID | Pick the label again; IDs differ between accounts |
| Gmail and Postgres credential IDs and names | Create and reselect credentials |
| Error workflow ID | Import the error handler first, then reselect it |
| `user_id`, typed into a node | Replace with the live project's user |
| Schema and table names | Check they match |

**Some setup is not in any file.** I set the database role's password and created the Supabase user by hand. Both would be repeated for each environment.

**Nothing flags a leftover test value.** While testing the error alert I put a fake `user_id` in the workflow and had to remember to change it back and publish again.

**The error path is hard to test.** The error workflow does not run for manual executions, so testing it meant publishing a deliberately broken workflow.

**Test can swallow live data.** Duplicates are skipped on user and Gmail message ID. If a test copy writes to the same table as live, live will skip any email that test saved first, without an error.

**Exports can carry data.** Pinned test data is included in a download. It was empty here, but it has to be checked every time, because alert emails contain login tokens in their links.

## What would help

- Environment variables for the label, `user_id` and table, so the same file runs in both places.
- A check before publishing that lists values that differ from live, or look like test values.
- A comparison of two workflow versions that shows changed settings rather than raw JSON.

## To do before calling this finished

- [ ] Import into a "live" copy with its own label and table, and record every manual change.
