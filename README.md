# ketycat

ketycat is a typing-practice project with a lesson catalog, six sample lessons,
timed and word-count Speed Tests, and a member dashboard with progress and
attempt history. The admin console manages curriculum, Speed Test presets,
account status, hide requests, audit logs, and site appearance metadata.

## Requirements

- Windows 11 with PowerShell and Node.js 22.18+ (tested against Node 22.20.0)
- Docker Desktop for the local PostgreSQL container, or an existing PostgreSQL
  server
- pnpm 12.18.0 through Corepack or npm

The workspace uses `apps/web`, `apps/api`, and `packages/typing-core` as described
in `docs/architecture.md`. The earlier empty `frontend/` and `backend/` folders
are not used.

## Start locally

Run the commands from the repository root in PowerShell.

| App                   | Private configuration | Example                              |
| --------------------- | --------------------- | ------------------------------------ |
| NestJS API and Prisma | `apps/api/.env`       | [Backend](apps/api/.env.example)     |
| React and Vite        | `apps/web/.env`       | [Local proxy](apps/web/.env.example) |

1. Copy the examples for each app. For local Docker, replace the sample password
   in both `POSTGRES_PASSWORD` and `DATABASE_URL`, and set a unique JWT secret.

   ```powershell
   if (-not (Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
   if (-not (Test-Path apps/web/.env)) { Copy-Item apps/web/.env.example apps/web/.env }
   ```

   NestJS, Prisma, and the seed command read `apps/api/.env` by default.
   Process variables take precedence. For a dedicated test configuration,
   `KEYCAT_ENV_FILE` can select an absolute path or a path relative to `apps/api`.
   If this variable still points to the former `.env.local` in your current
   terminal, clear it with `Remove-Item Env:KEYCAT_ENV_FILE -ErrorAction SilentlyContinue`.

2. Install dependencies and generate the Prisma Client. Corepack will use
   the pnpm version pinned in `package.json`:

   ```powershell
   corepack pnpm install
   corepack pnpm --dir apps/api prisma:generate
   ```

   If Corepack cannot download pnpm, use
   `npm exec --yes --package=pnpm@12.18.0 -- pnpm install` and the same prefix
   for the remaining pnpm commands. pnpm may ask to approve build scripts for
   `@prisma/engines`, `prisma`, and `esbuild`; do not approve unrelated package
   scripts or agent skills by default.

3. For local PostgreSQL, start the container with the local env file. When using
   managed Supabase PostgreSQL, skip this command:

   ```powershell
   docker compose --env-file apps/api/.env up -d postgres
   ```

   Schema migrations are versioned in `apps/api/prisma/migrations`. Run
   `corepack pnpm --dir apps/api prisma:migrate:deploy` only against the database
   you intend to change. Use a separate local test database for migration and
   constraint tests; never run test fixtures against managed Supabase.

   For the six approved sample lessons and the approved Speed Test presets, run
   `corepack pnpm --dir apps/api seed:local` only against a local PostgreSQL
   database. The command rejects remote hosts.

4. Open two terminals and start API and web:

   ```powershell
   corepack pnpm dev:api
   corepack pnpm dev:web
   ```

   The API dev command compiles TypeScript before starting NestJS so decorator
   metadata is available for request validation. Restart it after API source edits.

Open <http://127.0.0.1:5173>. The page calls `/api/v1/health` through Vite's
local proxy. The API listens on <http://127.0.0.1:3100/v1/health> by default.
If you change `API_PORT` in the API env file, set `API_PROXY_PORT` to the same
number in `apps/web/.env`. Vite uses this value for the development
proxy. The process variable `API_PORT` takes precedence for QA commands.

The public shell has `/`, `/register`, `/login`, `/verify-email`,
`/resend-verification`, `/forgot-password` and `/reset-password`. Member
`/dashboard`, `/lessons` and `/settings/password`, and admin `/admin`, require a
session. Members can browse their results at `/history` and start Speed Tests
at `/speed-test`. Admin access requires an account with the `ADMIN` role.
Set a unique `AUTH_JWT_SECRET` of at least 32 characters and `WEB_ORIGIN` for
the browser origin. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`SMTP_PASSWORD` and `EMAIL_FROM` in the private env file to deliver verification
and reset links. Without working SMTP, register cannot complete email delivery.

### Local Admin account

For local development only (do not use in staging/production):

- **URL**: `/admin` (Shop items management: `/admin/shop-items`)
- **Username**: `admin` (or email `admin@keycat.local`)

Sign in at `/login`, then open **Quản trị** at the bottom of the sidebar or navigate directly to `/admin`. Unauthenticated requests to `/admin` redirect to `/login`; non-admin accounts receive an access denied notice.

### Local demo

1. Sign in as a verified Member. Complete a Lesson, a Speed Test, and the fixed
   assessment. Review the official results and set an avatar in Profile.
2. Create a text template and submit it for publication. With a separate Admin
   session, approve the template. Open Explore as a Guest and locate its public
   listing.
3. In the Member's template editor, submit a request to hide the public version.
   The listing stays visible until an Admin approves the request under **Yêu cầu ẩn**.
4. In Profile, request account removal. Approve it from the Admin queue, reload
   the Member tab, then open **Tài khoản** in Admin to inspect retained results
   and audit entries. Restore the account and sign in again. The separately
   hidden template stays hidden.

Use a disposable test account for the demo. The automated Chrome journey below
covers these steps with local PostgreSQL and Mailpit.

### Local typing coach

After applying the latest migrations, set `ASSESSMENT_AI_MODE=mock` in
`apps/api/.env`. Open the fixed assessment, finish it and choose **Phân tích
kết quả**. To test the Admin fixture and fallback screens, set
`ADMIN_AI_MODE=mock` and open **Quản trị → Phân tích AI**. Restart the API after
changing either setting. Both modes work with empty Gemini keys.

The health endpoint returns HTTP 200 only when PostgreSQL responds to a simple
query. If the database is down, it returns HTTP 503; the web page shows
“Chưa sẵn sàng”. Missing or invalid `DATABASE_URL` prevents API startup.

## Checks

```powershell
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm format:check
Invoke-RestMethod http://127.0.0.1:3100/v1/health
```

The API smoke test requires a reachable PostgreSQL database. DB constraint
tests run only when `TEST_DATABASE_URL` points to a local database whose name
contains `_test`, `_ci` or `_db01_`; otherwise they are skipped. CI provisions
an isolated PostgreSQL 17 service, applies migrations and runs install, Prisma
generation, lint, typecheck, tests, build and formatting checks on pushes and
pull requests. The workflow is in `.github/workflows/ci.yml`.

### Local QA-03 in Chrome

Apply migrations and seed the lesson and Speed Test data in a disposable local
PostgreSQL database. Start the API with `WEB_ORIGIN=http://127.0.0.1:4193` and
point its SMTP settings at a local Mailpit instance. The QA test reads Mailpit
on `127.0.0.1:8125`. Provision an active, verified admin with email
`qa-admin@example.test` in that database and provide its password through
`KEYCAT_QA_ADMIN_PASSWORD` in the test shell. Set `API_PORT` to the same value
as the running API.

```powershell
corepack pnpm --dir apps/web exec playwright test --config playwright.qa.config.ts full-journey.spec.ts
```

The D-09 benchmark uses the same stack with a production web build and
`apps/api/tests/fixtures/qa-benchmark.sql` applied to the disposable database.
`KEYCAT_QA_BENCHMARK=once` enables `d09-benchmark.spec.ts` and serves the
production web build through Vite Preview. Additional load runs require
approval under D-09.

### Managed Supabase PostgreSQL

For Supabase, replace `DATABASE_URL` in `apps/api/.env` with a URL copied from the
project's **Connect** dialog. The direct URL has the form
`postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres`
and requires IPv6 or the Supabase IPv4 add-on. On an IPv4-only network, choose
**Session pooler** instead; its host and username differ from the direct URL.
Percent-encode reserved characters in the database password. The Supabase
project URL and publishable key cannot replace a PostgreSQL connection string.
The API connects through Prisma's PostgreSQL adapter. Keep the database URL out
of `apps/web` and every `VITE_` variable.
The currently declared `@supabase/ssr` and `@supabase/supabase-js` packages are
retained for later tasks but are not used by the foundation. No Supabase Auth
or client-side database access is configured. See the
[Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres).

The Prisma schema and migrations cover identity, curriculum, practice,
assessment and template moderation. The practice API verifies typing results
with the shared typing engine.
Keep private env files out of version control. Track the env examples and the
canonical workspace lockfile `pnpm-lock.yaml`.

Product and architecture documents remain in `docs/`. Their pending decisions
must be approved before implementing the related business tasks.
