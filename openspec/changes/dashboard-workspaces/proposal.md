# Proposal

## Why

Recruiters see their candidates only inside one job, and platform admins have all people and organizations on one long page. The owner asked on 2026-12-27 for two complete workspaces with a sidebar: one for recruiters, one for platform admins.

## What Changes

- Both roles get a sidebar, breadcrumbs, short messages after an action, and pages with search, filters, sorting and pages.
- Recruiters: overview with pipeline and activity, jobs, all candidates of their organizations, AI interviews, results, shortlisted candidates, settings. Talent stays.
- Platform admins: overview, organizations, recruiters, candidates, jobs, interviews, analytics, plans, settings, audit log.
- New read-only addresses for the numbers and lists. No address that exists changes its answer, except that the list of organizations has more fields.

Not built, because there is no data for it. The pages say so or leave it out, and never show an invented number:

- Scores for communication and problem solving. The AI scores the meaning of each answer for each skill. The consent text promises that accent and grammar are not judged.
- A recommendation or a written summary by the AI. Strong and weak skills are worked out from its points for each skill.
- Scheduled interviews. A candidate starts when they want, so the overview shows who has not started yet.
- Subscriptions. Organizations are not billed. The page says so.
- Logos and pictures. Initials are shown.
- Suspending or renaming an organization.

## Impact

- `supabase/migrations`: one new function that reads. No table, policy or stored row changes.
- `apps/api`: `applications`, `platform`. `apps/web`: all pages of both roles.
- Cost: none.
