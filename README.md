# Crowli

A daily job-search assistant: it finds postings, scores them against your rules, drafts tailored materials and tracks applications. It never submits or sends anything for you.

**Status:** early scaffolding. See the [build spec](docs/build-spec.md) for the plan.

## Run it locally

Needs Node 24 or later and pnpm.

```bash
pnpm install
cp -n .env.example .env.local   # then fill in your own keys
pnpm dev
```

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Privacy

No real personal data belongs in this repository: no resumes, profiles, tracker rows, contacts or keys. Test fixtures are synthetic.
