# AI interview platform

One repository for the hiring app and the interview engine. Login, roles and provisioning are
built. Jobs, interviews, recording and ranking are planned in `openspec/`.

    apps/api            NestJS API. The only part that holds Supabase keys.
    apps/web            Next.js, Tailwind and shadcn-style components.
    packages/contracts  Types shared by the API and the web app.
    packages/config     Shared TypeScript and lint rules.
    engine              DeepInterview (Apache 2.0): planning, live voice, scoring. Own tooling.
    supabase            Migrations, RLS policies, email templates, local config.
    tools/test-stack    Real Supabase Auth and PostgreSQL without Docker.
    openspec            Specs and planned changes.

## Run locally

Needs Node 22.20 or later, uv, and on Windows WSL. No Supabase project, Docker or API key is
needed. On Windows the first start of the stack installs Node and PostgreSQL inside WSL, in
`~/.cache/ai-interview`.

    npm install
    npm run build
    npm run stack      # terminal 1: login server, database, mail inbox
    npm run dev:api    # terminal 2, after the stack says READY: http://localhost:4000
    npm run dev:web    # terminal 3: http://localhost:3000

Emails are not sent. Read them at `http://127.0.0.1:54324/api/v1/messages`. The database is empty
on every start. To create the first administrator:

    npm run bootstrap:local -w @app/api -- --email you@example.com --name "Your Name"

The engine:

    cd engine/apps/agent
    uv sync --frozen --extra livekit --extra gemini --extra openai --extra supabase --extra tavily

On Windows, clone into a short path such as `C:\code\ai-interview`. Installing the engine fails when
file paths pass 260 characters. If you cannot move the folder, set `UV_PROJECT_ENVIRONMENT` to a
short path before `uv sync` and `npm run test:engine`.

## Set up with a Supabase project

Needs Node 22 or later. Use a development project first.

1. Install packages: `npm install`
2. Apply the migrations: `npx supabase link --project-ref YOUR-REF`, then `npx supabase db push`.
3. In the Supabase SQL editor, give the API its own database login with a long random password:

       alter role app_api login password 'LONG-RANDOM-PASSWORD';

4. In the Supabase dashboard, under Authentication:
   - Email provider: "Confirm email" ON, minimum password length 10. The API refuses
     registrations while confirmation is off.
   - URL configuration: site URL `http://localhost:3000`, and these redirect URLs:
     `/candidate/verify-email`, `/candidate/reset-password`, `/admin/reset-password`,
     `/admin/setup-password` (each with the site URL in front).
   - Email templates: paste the three files from `supabase/templates` into Confirm signup,
     Invite user and Reset password. The default templates do not work with this app.
   - SMTP: connect a mail provider. The built-in sender is limited to a few emails per hour.
5. Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to
   `apps/web/.env.local`, and fill them in. If your network has no IPv6, use the session pooler
   connection string with the user `app_api.YOUR-REF`.
6. Start both: `npm run dev -w @app/api` and `npm run dev -w @app/web`
7. Create the first administrator (works once), then open the emailed link:

       npm run bootstrap:admin -w @app/api -- --email you@company.com --name "Your Name"

Candidates start at `/candidate/register`. Staff start at `/admin/login`.

## Checks

    npm run typecheck
    npm run lint                # our code only, not the engine
    npm run test:unit
    npm run test:engine
    npm run test:integration    # database policies and the running API
    npm run test:e2e            # real browser, uses installed Chrome; run `npm run build` first
    npm run spec                # validates openspec/

The integration and browser tests start their own stack on the same ports, so stop `npm run stack`
first and do not run the two together. They never touch your Supabase project.

## Layers in the API

New features go in `apps/api/src/<feature>/` with four folders. Lint enforces the first two rules.

- `domain`: business rules. No framework, no vendor SDK, no other layer.
- `application`: use cases and the ports they need. Imports only `domain`.
- `infrastructure`: implements the ports with PostgreSQL, the engine or a vendor.
- `http`: controllers and request schemas.

## How access is enforced

- **Every API route is closed by default.** A route needs `@Public()` or `@Roles(...)`; without either it denies everyone.
- **Role and status come from the database on every request**, not from the token. Disabling an
  account or signing out therefore takes effect on the next request.
- **The API cannot read tables directly.** It logs in as `app_api`, which can only switch to the
  signed-in user (RLS applies) or call the functions in the `app_private` schema.
- **Roles cannot be changed by users.** Column grants block it even if a policy is wrong.
- **Session tokens are httpOnly cookies.** The browser never receives a Supabase key.
- **CSRF:** state-changing requests must carry the `WEB_ORIGIN` origin.
- **Existing emails are not revealed** by registration, login or password reset.
- Recruiters cannot see candidate profiles yet. Add a policy tied to applications with that module.

## API

All paths start with `/api/v1`.

| Method and path | Who |
|---|---|
| POST /auth/candidate/register, verify-email, resend-verification, login, logout, forgot-password, reset-password | Public |
| POST /auth/admin/login, logout, forgot-password, reset-password, setup-password | Public (no registration) |
| POST /auth/refresh | Refresh cookie |
| GET, PATCH /candidate/profile | Candidate |
| GET /admin/profile | Recruiter, platform admin |
| POST /platform/admins, /platform/recruiters | Platform admin |
| GET /platform/users, PATCH /platform/users/:id/status | Platform admin |
| GET, POST /platform/organizations | Platform admin |
| GET /organizations/:organizationId, /organizations/:organizationId/members | Members, platform admin |

## Going live

- Serve the web app over HTTPS and set `WEB_ORIGIN` to that address. Cookies become `Secure`.
- **Put a host or proxy in front of Next.js that sets `X-Forwarded-For`** (Vercel, Cloudflare,
  nginx with `$proxy_add_x_forwarded_for`). Next.js passes on whatever address the visitor claims,
  so on a bare server the per-address limits can be avoided. Per-account limits still hold.
- Keep the API private so that only the web server can reach it.
- `API_INTERNAL_URL` is read when the web app is built.
- In Supabase, turn on IP address forwarding for Auth, so its own limits count visitors and not
  your API server. This needs a new-style secret key (`sb_secret_...`).
- Set `DATABASE_CA_CERT` so the API verifies the database certificate.
- Add multi-factor sign-in for platform admins. It is not part of this module.
