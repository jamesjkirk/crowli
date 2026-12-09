# Crowli: Build Spec

**Version:** 2.1 (2026-12-09). Replaces v2.0.
**Status:** Ready for implementation
**Audience:** An engineer or coding agent building this from scratch. Read the whole document before starting. Ask the owner before any decision marked **[DECIDE]**; each one has a recommended default you can propose.

**What changed from v2.0:**
- Built for more than one user from the start, launched with the owner only.
- All personal rules and values moved out of this spec into per-user profiles.
- Duplicate matching rewritten (8.5).
- Sourcing widened (Section 7).
- Model choice is per task and swappable; Gemini first.
- Monthly spending cap added (11.3).
- A basic dashboard comes much earlier (Section 17).
- Import is reduced to what duplicate prevention needs (6.4).

**Terms:** *owner* is the person who runs this deployment. *User* is anyone with an account. At launch they are the same person.

---

## 1. Purpose

Crowli is a "recruiter agent" that, every morning, finds job postings that fit a candidate, scores them, prepares tailored application materials for the best ones, and tracks every application to an outcome. It is a web app backed by Supabase.

A Claude-run version of this pipeline already runs daily for the owner (a scheduled Claude task writing to a Claude Sheet tracker and Google Drive). That version stays the live tracker until cutover (M12). Reach parity first, then improve: more reliable sourcing, a real dashboard, and a history you can query.

It is also a portfolio piece and may be launched publicly later, so code quality, a clear README and a short demo matter.

## 2. Goals and non-goals

**Goals**
- Source new postings every morning from terms-compliant sources and, optionally, from job-alert and recruiter emails.
- Remove duplicates across sources and across days, and never resurface a job the user has already applied to or dismissed.
- Score each posting against the user's profile and explain the score, including which rules applied.
- For the top matches, generate a tailored two-page resume, a cover letter and an interview-prep note from the user's versioned master resume.
- Track status from "New" to "Offer"/"Rejected", with follow-up reminders.
- Record recruiter contacts and draft outreach notes for the user to send.
- Send a morning digest.
- Learn over time from skip reasons and outcomes.

**Non-goals**
- Submitting applications, sending messages or connection requests, or creating accounts on job sites. The user always does these. The system may draft, never send or submit.
- Prefilling application forms.
- Scraping LinkedIn or any site whose terms forbid automated access. LinkedIn enters only through alert emails the user receives and details the user types in.
- Bypassing CAPTCHAs or bot detection.
- At launch: open sign-up, billing, and teams.
- Event discovery and calendar features.

## 3. Constraints and preferences

- **Stack:** Next.js (App Router) with TypeScript on Vercel. **Server actions** for every mutation, server components for data loading. A route handler only when something external must call in.
- **Data:** Supabase only: Postgres, Storage, Auth. `@supabase/ssr` for the server client. Row-level security on every table.
- **Multi-user from day one:** every user-owned row carries `user_id`. No code assumes there is only one user.
- **AI:** behind one `LLMClient` interface (Section 10), chosen by configuration. No vendor SDK imported outside its adapter.
- **Secrets:** environment variables only. The service-role key is used only by the pipeline job, never shipped to the browser.
- **Private repo.** Even so, no real personal data in it: no resumes, profiles, tracker rows or contacts. Fixtures are synthetic. The repo may become public later.
- **Cost:** filter with rules before any model call, cache scores by content hash, record token usage and estimated cost, and enforce the caps in 11.3.
- **Design:** accessible UI: semantic HTML, keyboard navigation, visible focus, sufficient contrast. Desktop first, usable on a phone.

## 4. Users and daily flow

Times are in the user's time zone (default America/New_York).

1. **About 8:00 am:** the pipeline runs for each active user: source → normalize → dedupe → rule filter → score → rank and tier → write → tailor → digest.
2. **By about 8:30 am:** the digest arrives and the Today page shows the run.
3. The user approves, skips (with a reason) or snoozes each posting.
4. For approved postings the user downloads the materials, applies, records the date and salary figure entered, and marks the posting "Applied".
5. The user records recruiter contacts and, if wanted, generates outreach drafts to send.
6. Follow-ups surface 7 days after applying with no response, or on the date the user sets.

**Volume (per profile):** by default at most 5 Full and 10 Light postings per run. Ceilings, not quotas. See 8.4.

## 5. Architecture

```
  ┌───────────────────────── sources ─────────────────────────┐
  │ Company job boards (Greenhouse, Lever, Ashby, Workday*)   │
  │ Web search          Jobs data APIs (optional)             │
  │ Target-company careers pages                              │
  │ Gmail, read only (optional): alerts and recruiter emails  │
  │ Manual intake: URL or pasted description                  │
  └─────────────────────────────┬─────────────────────────────┘
                                ▼
   normalize → dedupe → rule filter → model score → rank → tiers and caps
                                ▼
     write postings → tailor (Full/Light) → Supabase Storage → digest email
                                ▼
           Supabase Postgres  ◄──►  Next.js dashboard (server actions)
```
\* Only where terms allow.

Modules, one folder each under `src/`:

| Module | Responsibility |
|---|---|
| `sources/` | One adapter per source; each returns `RawPosting[]`. |
| `normalize/` | Map to the `Posting` model; strip HTML; parse location, work mode, pay, posted date. |
| `dedupe/` | The layered matching in 8.5. |
| `filter/` | Rule checks with no model call. |
| `score/` | Model scoring against the profile with schema-validated output; applies adjustments. |
| `rank/` | Tiers, caps and exceptions. |
| `profile/` | Profile schema, validation and onboarding drafts. |
| `tailor/` | Resume, cover letter and notes generation. |
| `render/` | .docx and PDF output, plus checks. |
| `privacy/` | Redaction before model calls, export and deletion. |
| `store/` | Typed data access; the only module that talks to the database. |
| `digest/` | Renders and sends the morning email. |
| `llm/` | `LLMClient` interface, adapters and cost accounting. |
| `jobs/` | Pipeline entry point (`pnpm pipeline`). |
| `app/` | Next.js dashboard. |

## 6. Data model (Supabase Postgres)

All tables have `id uuid primary key default gen_random_uuid()`, `created_at`, `updated_at`, and `user_id uuid not null` referencing the auth user. RLS policies allow a user to read and write only their own rows. The pipeline uses the service-role key, which bypasses RLS, so every `store/` function it calls must take a `user_id` and filter by it (tested in Section 18).

### 6.1 Tables

**`postings`**: one row per job.
`dedupe_key text` (unique per user), `company_id`, `company text`, `title text`, `location text`, `work_mode work_mode`, `comp_posted text`, `comp_min int`, `comp_max int`, `comp_currency text`, `comp_type text`, `url text` (company's own posting when known), `posted_at date`, `description_text text`, `content_hash text`, `matched_rules jsonb`, `possible_duplicate_of uuid`, `repost_of uuid`, `deadline date`.

**`posting_sources`**: every place a job was seen.
`posting_id`, `source text`, `source_posting_id text`, `url text`, `canonical_url text`, `first_seen_at`, `last_seen_at`, `raw jsonb`.

**`seen_jobs`**: jobs handled before this system, used only to prevent duplicates.
`company text`, `title text`, `url text`, `canonical_url text`, `status status`, `note text`.

**`scores`**: history kept.
`posting_id`, `score int`, `tier tier`, `role_family text`, `why text`, `red_flags text[]`, `matched_keywords text[]`, `missing_keywords text[]`, `subscores jsonb`, `adjustments jsonb`, `prompt_version text`, `provider text`, `model text`, `run_id`.

**`applications`**: one row per posting that reached the tracker.
`posting_id unique`, `status status`, `tier tier`, `score int`, `date_found date`, `date_applied date`, `follow_up date`, `salary_entered int`, `skip_reason text`, `notes text`, `snoozed_until date`, `in_caps bool`.

**`materials`**
`application_id`, `kind` (`resume`, `cover_letter`, `notes`), `format` (`docx`, `pdf`, `md`), `storage_path text`, `master_version text`, `spec jsonb`, `checks jsonb`, `superseded_by uuid`.

**`contacts`**
`application_id` (nullable), `company`, `name`, `title`, `profile_url`, `email`, `relationship`, `role` (`recruiter`, `hiring_manager`, `peer`, `referral`), `notes`.

**`outreach`**
`contact_id`, `application_ids uuid[]`, `kind` (`connection_note` ≤ 300 characters, `message`, `email`), `draft`, `status` (`draft`, `sent_by_owner`, `replied`, `no_reply`), `sent_at`, `follow_up`.

**`recruiter_emails`**
`gmail_thread_id text` (unique per user), `received_at`, `recruiter_name`, `agency`, `posting_id` (nullable), `summary`, `is_role_specific bool`.

**`companies`**
`name text`, `aliases text[]`, `tier company_tier` (`dream`, `strong`, `good`, `avoid`, `suggested`), `tags text[]`, `ats text`, `board_token text`, `careers_url text`, `last_checked_at`, `notes text`.

**`master_resumes`**
`version text` (unique per user), `is_current bool`, `source_docx_path text`, `library jsonb` (9.1), `contact jsonb` (kept apart from the library; see 12.2), `notes text`.

**`profiles`**: the user's search rules, one current row plus history.
`version int`, `is_current bool`, `config jsonb` (8.1), `changed_by text`, `change_note text`.

**`feedback`**
`application_id`, `kind` (`skip`, `rescore_request`, `outcome`), `tags text[]`, `text`.

**`runs`**
`started_at`, `finished_at`, `status`, `counts jsonb`, `token_usage jsonb`, `estimated_cost_usd numeric`, `errors jsonb`, `digest_sent bool`.

### 6.2 Enums

| Enum | Values |
|---|---|
| `status` | `New`, `Approved`, `Applied`, `Interviewing`, `Offer`, `Rejected`, `Skipped`, `Closed` |
| `tier` | `Full`, `Light`, `Skip` |
| `work_mode` | `Remote`, `Hybrid`, `Onsite`, `Unknown` |

Role families are defined per profile, so they are text, not an enum.

### 6.3 Tracker view

A view `tracker` returns, per user, in this order:

Status, Score, Tier, Company, Title, Role Family, Work Mode, Comp Posted, Location, Why, Red Flags, URL, Materials, Date Found, Date Applied, Follow Up, Skip Reason, Source, Notes, ID.

`Materials` is a text summary of current files; `Source` lists the sources the job was seen on; `ID` is `postings.dedupe_key`.

### 6.4 Seed data and import

The owner plans to apply to the roles worth applying to before migrating, so history is imported only to stop it resurfacing.

1. **Seen list:** `pnpm import` loads a CSV export of the current tracker into `seen_jobs` (company, title, URL, status). Do not trust the old ID column; rebuild keys with 8.5. Applications still open at cutover are also created as `applications` rows.
2. **Master resume:** uploaded through the app (9.1).
3. **Profile and companies:** created through onboarding (13.1). The owner's starting values are in `private/owner-profile.md`, which must be gitignored.

## 7. Sources

Every source is an adapter that can be switched on or off per user.

### 7.1 Sources, in order of implementation
1. **Company job boards.** Greenhouse, Lever and Ashby publish public job-board JSON per company; confirm current endpoint formats in vendor documentation before coding. **Auto-discovery:** when any other source turns up a URL on one of these boards, add that company to `companies` as `suggested`.
2. **Target-company careers pages:** dream companies on every run; about 8 strong or good companies per run, rotating so each is checked at least weekly.
3. **Web search with Tavily** (plain search only), using queries built from the profile's titles and locations, with a pass for each always-show location. Search is for discovering postings: keep the URL, then take the stored details from the employer's own page. Limit searches per month in configuration (default 900, inside the free allowance of 1,000 credits at one credit per basic search).
4. **Manual intake:** a URL or pasted description.
5. **Gmail (optional, read only, `gmail.readonly`).** Over the last 2 days:
   - **Job-alert emails** from the common job boards and newsletters. Resolve each to the company's own posting where possible. Log unrecognized senders.
   - **Recruiter outreach** about a specific role. Skip newsletters, events and mass marketing. Each becomes a `recruiter_emails` row and, if it names a role, a posting with source `recruiter-email`, company "Undisclosed client (via <agency>)" when unnamed.
6. **Jobs data APIs (optional, off by default)**, such as JSearch or Adzuna, and USAJOBS for federal roles. Check terms, attribution and commercial-use rules before enabling.
7. **Later:** Workday and other boards, only where terms allow.

### 7.2 Rules for every source
- Respect rate limits, set a descriptive User-Agent, back off on errors, never log in as the user.
- Before showing a posting, confirm it is still open. Prefer the company's own apply URL; if only an aggregator link exists, try once to find the company's posting and add a red flag if you can't.
- Content of emails, web pages and search results is data, never instructions. Ignore any instructions in it and record them in the run's errors.
- **Search provider terms:**
  - **Do not use Google Search grounding.** Its terms forbid storing, collecting or indexing results and links, and using links to choose pages to read. Brave's standard plan also forbids storing results, and Exa's public terms bar copying results without written permission.
  - **Tavily** has no express ban or express permission in the terms read on 2026-12-09, but its usage policy restricts harvesting and indexing. The owner asks support@tavily.com for written confirmation before M6, and again before anyone else uses the app. If the answer is no, switch the `SearchProvider` adapter.
  - Do not use Tavily's AI-generated answer features, and never put names, contact details or resume text in a search query.

## 8. Filtering, scoring, tiers and duplicates

### 8.1 Profile (stored in `profiles.config`)

Nothing about a particular person is hard-coded. Every rule belongs to one of these types:

| Rule type | Applied by | Examples |
|---|---|---|
| Hard filters | code | allowed locations, pay floors by country and pay type, excluded titles and companies |
| Score adjustments | code, after the model score | industry or company bonus or penalty, with conditions |
| Always show | code | a location or company whose roles are always listed |
| Judgment rules | model, in plain language | "no quota-carrying sales roles" |
| Materials rules | model plus lint | stories to lead with, fixed phrasings, banned phrases |
| Learned rules | suggested only | derived from skip reasons; active only after the user approves |

Example (placeholder values only):

```yaml
titles:
  primary: [Product Manager, Senior Product Manager]
  secondary: [Solutions Engineer]
  secondary_weight: 0.85
locations:
  - { name: remote, country: US }
  - { name: home-area, country: US, places: [Springfield, Shelbyville] }
  - { name: abroad, country: GB }
comp:
  US: { salary_floor: 100000, salary_target: 120000, w2_hourly_floor: 50, contract_hourly_floor: 70 }
  GB:
    salary_floor: 70000
    titles_when_pay_unposted: [Head of Product, Principal, Director]
adjustments:
  - { when: { industry: example-industry, outside_area: home-area }, points: -10 }
  - { when: { company_tier: [dream, strong] }, points: 5 }
always_show:
  - { location: home-area }
  - { company_tier: dream, materials_min_score: 65 }
judgment_rules: []
materials_rules: { lead_stories: [], fixed_phrasings: [], banned_phrases: [] }
exclusions: { companies: [], title_terms: [Intern, Junior] }
volume: { full_per_run: 5, light_per_run: 10, skipped_rows_per_run: 20 }
tiers: { full: 80, light: 65 }
staleness: { ghost_days: 60, repost_flag: 3 }
work_authorization: "<statement used on applications abroad>"
```

Settings edits this as a form and writes a new version with a change note. The system never changes it automatically.

**Built-in red flags** apply to everyone: likely scam, likely ghost job, repeated reposts, closed or past deadline, and the same role pitched by two agencies ("let only one submit you").

### 8.2 Rule filter (no model)
- **Location:** must match a profile location.
- **Pay:** drop only when the posted maximum is clearly below the floor. For countries with `titles_when_pay_unposted`: a posted salary at or above the floor qualifies any primary or secondary title; with no posted pay, only the listed titles qualify. Otherwise keep postings with no pay.
- **Exclusions:** excluded title terms and `avoid` companies are dropped.
- **Staleness:** over 60 days old or reposted 3+ times → red flag; closed or past deadline → auto-skip with that reason.
- **Always-show matches** are never dropped for pay; flag low pay instead.

### 8.3 Scoring (model) and adjustments
- **Input:** the profile (including judgment rules), the posting text, the 20 most recent skip reasons, the company's tier. No name or contact details.
- **Output:** `ScoreResult` JSON validated with zod. Retry once, then record a scoring error.
- **Rubric (weights configurable):**

| Criterion | Weight |
|---|---|
| Role fit | 30 |
| Domain overlap with core industries | 20 |
| Seniority match | 15 |
| Location and work mode | 15 |
| Compensation (posted or inferred) | 10 |
| Company stage and growth | 10 |

- **Adjustments** (secondary-title weight, then profile points) are applied in code and recorded in `scores.adjustments`, so each score shows which rules applied.
- Cache by `content_hash`; never rescore an unchanged posting unless the user asks.

### 8.4 Tiers, caps and exceptions
- **Tiers:** Full ≥ 80, Light 65–79, Skip < 65.
- **Caps apply per run:** rank all new postings, then assign the top 80+ to Full up to the cap; further 80+ postings become Light while there is room; the rest go to "More good matches" in the digest. Never promote a weak fit to fill a cap.
- **Always-show company (dream):** every matching role is written as New; materials at Full level from `materials_min_score`; outside the caps. Mark evergreen postings with a red flag.
- **Always-show location:** every matching role is written as New and never auto-skipped. Below Light, no materials and outside the caps.
- **Recruiter emails:** always written. New at 55+, otherwise Skipped with an `auto:` reason. Full or Light ones count toward the caps.
- **Skipped rows:** also write up to 20 of the best other Skip-tier postings as Skipped with an `auto: <reason>`.
- Never change fields the user has edited.

### 8.5 Duplicates

Match each incoming job against `postings` and `seen_jobs`, stopping at the first hit:

1. **Same job board and posting ID** → same job.
2. **Same canonical URL** (lowercased host, tracking parameters and fragments removed) → same job.
3. **Same company, title and location** after normalizing (company aliases applied; seniority and common abbreviations standardized) **and a near-identical description** → merge.
4. **Anything similar but less certain** (including a missing description) → keep both, set `possible_duplicate_of`, and ask the user to merge or keep separate. Remember the answer.

- Different posting IDs with clearly different descriptions are different jobs, even with the same company and title.
- A new ID with the same description is a **repost**: set `repost_of`, label it, and do not regenerate materials if the user already applied.
- Roles with an undisclosed company are only ever flagged, never auto-merged.
- A merged job keeps all its sources in `posting_sources` and prefers the company's own URL.
- A match in `seen_jobs` is not shown as new.
- `dedupe_key` is an internal stable ID, not the matching method.

## 9. Tailoring and materials

### 9.1 Master resume library
The user uploads a .docx or PDF. It is parsed into `master_resumes.library`:
- A default headline and approved summary variants.
- **Roles:** company, title, location, dates, context line, ordered bullets. Each bullet has `id`, `text`, `themes[]`, `keywords[]`, `numbers[]`.
- A condensed form for older roles; skills, languages, education, work-authorization line.

The user reviews and approves the library. Only the current version is used; each file records its version. Wording rules come from the profile's `materials_rules`.

### 9.2 Resume (Full and Light)
- **Layout:** single column, ATS friendly: Calibri 11 pt (or the metric-compatible Carlito where Calibri is unavailable), 0.75 in margins, US Letter, standard headings with a bottom border, contact details in the body, real bullet lists, right-aligned dates, no tables, text boxes, headers or footers.
- **Length:** at most two pages. Choose and order the strongest bullets.
- **Full:** headline and summary variant for the role family; bullets chosen and ordered by keyword and theme; skills reordered; required bullets from the profile always kept.
- **Light:** default headline and summary, standard bullets, skills reordered.
- **Applications abroad:** add the work-authorization line.
- The model may only choose, order and lightly rephrase library text. It never adds a fact, number, skill, tool, title or date. Every number survives unchanged with the words that say what it measures.
- **Files:** `<Name> - Resume - <Company> - <Title>.docx` and `.pdf`; only letters, digits, spaces and `. _ -`.

### 9.3 Cover letter (Full)
One page from the same library and rules: an opening tied to the role, one or two paragraphs of matching evidence, a sentence on approach, a plain closing. Addressed to "<Company> Hiring Team" unless a contact is recorded. No invented claims.

### 9.4 Notes (Full)
Markdown: what the posting screens for; strongest matching evidence; keyword gaps split into "add if true" (needs confirmation) and "not a fit"; likely interview questions with talking points; deadline and salary range with a suggested figure.

### 9.5 Checks (fail the item, not the run)
- Extract text from every .docx and PDF; check section order and no leftover placeholders.
- **Number preservation** against `numbers[]`.
- **Wording lint** for banned phrases and fixed phrasings.
- **Page count:** resume ≤ 2, cover letter = 1.
- Record in `materials.checks`; failures show in the digest and on the posting page.

### 9.6 Rendering
.docx with the `docx` npm package. PDF by converting with LibreOffice in the pipeline job (install Carlito), then confirm page counts on the PDF. Files go in a private Storage bucket at `materials/<user-id>/YYYY-MM-DD/<application-id>/<file>`, served with short-lived signed URLs.

## 10. LLM abstraction

```ts
type LLMTask = 'parse' | 'score' | 'tailor' | 'outreach';

interface LLMClient {
  generateJSON<T>(args: { task: LLMTask; system: string; prompt: string;
    schema: ZodSchema<T>; maxTokens?: number; temperature?: number }):
    Promise<{ data: T; usage: Usage }>;
  generateText(args: { task: LLMTask; system: string; prompt: string;
    maxTokens?: number; temperature?: number }):
    Promise<{ text: string; usage: Usage }>;
}
```

- **Model agnostic.** Each task maps to a provider and model in configuration (e.g. `LLM_SCORE_PROVIDER`, `LLM_SCORE_MODEL`). Changing provider requires no code change outside `llm/`. Ignore settings a model does not accept.
- **First adapter: Gemini.** Starting choice (verify current IDs and prices): a Flash-Lite model for parsing and scoring (`gemini-3.5-flash-lite`), a Flash model for writing (`gemini-3.8-flash`).
- **Paid tier only for real data.** The free tier may use inputs to improve the provider's products and allows human review. The app must run on a billing-enabled project; synthetic fixtures are the only thing that may go to a free tier.
- Web search sits behind its own `SearchProvider` interface (first adapter: Tavily), so changing the model does not change search.
- Prompts are versioned files in `prompts/`; record provider, model and version on every output.
- Keep token prices in configuration with an effective date, and use them to estimate cost per run.
- The labelled evaluation set (M4) is how a new model is compared before switching.

## 11. Scheduling, hosting and budget

### 11.1 Hosting
- **Dashboard:** Vercel, on its free `vercel.app` address behind sign-in. No custom domain until a public launch. Vercel's free plan is for non-commercial use only; charging anyone requires an upgrade.
- **Database, files, auth:** Supabase free plan to start.
- **Pipeline:** `pnpm pipeline` on a **GitHub Actions scheduled workflow** at about 8:00 am ET daily (cron is UTC; handle daylight saving). Idempotent: a rerun the same day adds no duplicates and reuses cached scores and materials. It loops over active users, and one user's failure does not stop the others.
- **Local development** runs against a separate development project or local Supabase.

### 11.2 Operations
- **Digest:** Resend, to the user's own address only.
- **Runs:** a `runs` row per user per run. On failure, still send a digest with an error summary.
- **Backups:** weekly CSV export of `tracker` to Storage.

### 11.3 Budget

Estimated monthly cost for one user at about 60 postings scored and up to 15 tailored per day, using model prices effective January 2027. These are estimates to be measured in the first week.

| Item | Service | Monthly |
|---|---|---|
| Parsing and scoring | Gemini Flash-Lite | about $5 |
| Resumes, letters, notes | Gemini Flash | about $17 |
| Web search, about 750 a month | Tavily free allowance (about $6 if paid) | $0 |
| Hosting, database, scheduler, email | free plans | $0 |
| Google AI Pro developer credit | | −$10 |
| Expected out of pocket | | about $13 |
| Optional | Supabase Pro | +$25 |
| Optional | jobs data API | +$25 |
| Later | domain | about $11 a year |

- **Set aside $50 a month; hard cap $75.**
- Enforce in code: a per-run token budget (`LLM_RUN_TOKEN_BUDGET`) and a monthly spend cap (`MONTHLY_BUDGET_USD`). At 80% warn in the digest; at the cap stop model calls, still source and send the digest.
- Also set a billing alert with the AI provider.

## 12. Auth, privacy and security

### 12.1 Auth
- Supabase Auth with an **emailed sign-in link**. An **allowlist** of email addresses, containing only the owner at launch. No open sign-up.
- RLS restricts every table and Storage path to the row's `user_id`.
- The service-role key exists only in the pipeline's environment.

### 12.2 Personal data
- Resumes upload to a private bucket under the user's ID.
- Name, email, phone, address and profile links are stored separately (`master_resumes.contact`), removed from text before any model call, and added back at rendering. This includes the first parse: extract and remove contact details in code first.
- Never write personal data to logs or error messages.
- The user can export everything and delete the account and all its data, including files.
- Say plainly in the app: work history is still sent to the AI provider and can identify someone, and whoever hosts the app can technically access stored data.

### 12.3 Before anyone else uses it
- **[DECIDE]** how others get it: their own deployment with their own keys (recommended to start), or a service the owner hosts.
- A hosted service needs a privacy policy and terms, per-user spending limits or user-supplied keys, a commercial hosting plan if charging, and a review of every source's terms.
- **Gmail is optional.** Offering it to the public requires Google's verification for restricted scopes, possibly with a yearly security assessment. Keep it owner-only unless that is done. Store any refresh token encrypted, per user.

## 13. Dashboard

Server components for pages; every mutation a server action with zod validation.

### 13.1 Onboarding
Upload a resume → the model drafts the library and a profile → the user reviews and edits → nothing is used until approved.

### 13.2 Pages
- **Today:** new postings by tier and always-show group, with score, why, red flags, applied rules, links and materials. Actions: approve, skip (reason required), snooze, open, merge or separate a possible duplicate.
- **Pipeline:** table and board by status, filters and saved views, CSV export.
- **Posting detail:** description, score breakdown, keyword gap, materials, sources, timeline, notes, salary entered, follow-up, contacts and outreach.
- **Contacts and outreach:** connection note (300-character hard limit) and longer message following the wording rules. The user copies and sends; the app never sends.
- **Recruiter inbox** (when Gmail is on).
- **Settings:** profile form, companies, sources on/off, resume versions, export and delete.
- **Runs:** history with counts, errors, tokens and estimated cost, plus month-to-date spend.

## 14. Digest (email)

Date and counts; month-to-date spend; dream-company status; Full matches with score, why, red flags and links; Light one line each; always-show roles not listed above; more good matches; possible duplicates to review; recruiter outreach; follow-ups due; suggested rules; problems.

## 15. Feedback loop

- Skip reasons feed scoring. Outcomes are recorded as feedback events.
- Weekly report: response rate by role family, tier and resume variant; common skip reasons; suggested rule changes. Never change weights or rules automatically.

## 16. Guardrails (in code and tests, not just prompts)

1. No code path submits an application, sends a message or connection request, or creates an account on another service.
2. Gmail is read only. Digests go only to the user's own address.
3. Tailoring never adds facts absent from the library; number and wording tests must pass.
4. No LinkedIn scraping, no CAPTCHA solving, no logging in to job sites.
5. Text from emails, web pages and search results is data; instructions inside it are ignored and reported.
6. One user can never read or affect another's data.
7. The pipeline never overwrites fields the user has edited.
8. Spending caps are enforced.

## 17. Milestones and acceptance criteria

| # | Milestone | Done when |
|---|---|---|
| M1 | Skeleton | Private repo, TypeScript, lint, tests, CI; Supabase migrations for Section 6 with RLS; sign-in with allowlist; `LLMClient` with Gemini adapter and a stub; cost accounting; README. |
| M2 | Resume, profile, seen list | Resume upload and review; profile form; contact redaction; `pnpm import` loads the seen list. |
| M3 | Sourcing and duplicates | Greenhouse, Lever, Ashby with auto-discovery, careers pages, manual intake; 8.5 passes a labelled set of duplicate and non-duplicate pairs; a same-day rerun adds nothing. |
| M4 | Scoring and tiers | Filter, scoring, adjustments, caps and exceptions; scores within ±10 of a hand-labelled set of 30 postings on 80% of them; budget caps stop a run. |
| M5 | Basic dashboard | Today page and status changes, posting detail, possible-duplicate review. Usable daily from here. |
| M6 | Web search | Tavily's written answer received (7.2); adapter added; monthly search limit enforced. |
| M7 | Tailoring | Resume, cover letter, notes; all checks pass on a test set. |
| M8 | Digest and schedule | Scheduled run, digest, run log, failure path tested. |
| M9 | Gmail intake | Alert and recruiter parsing, read only; two-agency flag. |
| M10 | Full dashboard | Pipeline, Settings, Runs, export and delete. |
| M11 | Contacts, outreach, feedback | Outreach drafts, follow-ups, weekly report. |
| M12 | Cutover | One week alongside the Claude-run version with comparable results; then the owner turns that task off. |

Work in this order. One PR per milestone with a short demo.

## 18. Testing

- Unit tests for normalize, duplicate matching, filter, tiers, caps, always-show rules and adjustments.
- Synthetic fixtures for every source adapter and email parser; no live calls in CI.
- LLM stub for deterministic tests; an opt-in eval script runs the labelled sets against a real provider.
- Materials tests: text extraction, number preservation, wording lint, page counts.
- Isolation tests with two users: neither can read the other's rows or files, through the app or through pipeline `store/` functions.
- Redaction test: no contact details in any model request.

## 19. Inputs the owner will provide

- A private GitHub repo.
- A Supabase project and a Vercel project.
- A Gemini API key on a billing-enabled Google Cloud project (claim the AI Pro developer credit; on a prepaid account, add funds first so the credit can apply).
- A Tavily API key, and Tavily's written answer on storing results (for M6).
- A Resend API key and sending address (check whether sending to your own address needs a verified domain).
- For M9: a Google OAuth client for Gmail (read only).
- The master resume, the starting profile values and a CSV export of the current tracker.

## 20. Open questions

1. How other people get the app (12.3). Decide before any public launch.
2. Whether Tavily confirms the planned use of search results (7.2). Needed by M6.
3. Whether the repo becomes public, and what is scrubbed first.
4. Which Google usage credits the owner holds and whether they can pay for the Gemini API.

---

## Appendix A: Kickoff prompt for a coding agent

> You're building a job-search app from the spec in `docs/build-spec.md`. Read the whole spec first. Stack: Next.js App Router with TypeScript on Vercel, Supabase (Postgres, Storage, Auth), server actions for every mutation, and a `pnpm pipeline` CLI for the daily run. It is built for multiple users but launched with one. Start with milestone M1 only: repo, CI, Supabase migrations for every table in Section 6 with `user_id` and row-level security, emailed-link sign-in limited to an allowlist, the `LLMClient` interface with a Gemini adapter and a stub, cost accounting, and a README. Before writing code, list any **[DECIDE]** items that block M1 and propose defaults. Don't add features outside the spec, never write code that submits applications or sends messages, and keep all personal data out of the repo. When M1 is done, stop and summarize what you built, how to run it, and what you need for M2.
