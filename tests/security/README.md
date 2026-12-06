# Security checks (database)

Runs the migrations on a throw-away local PostgreSQL database with a small Supabase look-alike
(`00_supabase_stub.sql`), loads problem data (`10_seed.sql`), then tries the attacks from the
security report (`20_checks.sql`). Never point this at the real Supabase project.

```bash
PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash tests/security/run.sh
```

Each block prints what it expects. `ERROR` lines are expected where the check says
"expect error / denied / taken".

| Block | What it proves |
|---|---|
| A1 | Duplicate attempts are backed up, then removed; the finished one is kept |
| B/H | Junk answers (`"x"`, huge numbers) no longer break scores or the coin board |
| L1–L3 | Login gives a 64-char token; unknown code returns `{error}`; old code-only functions are closed |
| S1–S2 | Calls without a valid token fail with `session` |
| G | Same phone continues; another phone gets `taken` |
| V | `save_answers` keeps only valid answers to this test's questions |
| TC3 | A finished attempt cannot be opened from another phone while the test is live |
| R, R2, R3 | Rate limit per address (20 wrong / 15 min) and per code (10 wrong / 15 min) |
| X | Logout ends the token |
| C | Database allows only one attempt per child per test |
| M | With MFA set up, the teacher needs the second step (aal2) |
| P, P2 | Data purge: only the teacher, only for data older than 30 days |
| K | Invalid question data is rejected |
| BKT | Image bucket: images only, 2 MB max |
| T | Tokens are stored only as hashes |
| TS, TL | Teacher-only coin lookup; teacher can log a child out of all phones |
| F1 (007) | 250 wrong codes from 250 faked addresses: site-wide limit stops them after 200; works again after 15 min |
| F3 (007) | Helper functions have a fixed search_path and cannot be called by visitors |
