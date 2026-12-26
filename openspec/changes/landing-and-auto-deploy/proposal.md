# Proposal

## Why

The product has no page that explains it. Someone else will build that page and needs a place, a brief and a way to publish. Every deploy today is typed by hand on one laptop.

## What Changes

- `apps/landing`: a small static website with a working first page, and a README that is the brief for its builder. It uses nothing else of this repository, so the folder alone can be sent to someone.
- It was first published at `landing.nexhire.space`. Since the owner asked for it on 2026-12-26, it is at `nexhire.space` instead.
- GitHub Actions run all checks on each change. After a push to `main` that passes, they deploy everything that changed.
- The deploy commands read keys from Google Secret Manager and no longer from files on the laptop. GitHub stores no key.

Out of scope:

- The finished landing page and its texts, and the pages about price, refunds, terms and contact.
- Moving or changing the old WordPress site. It is only hidden.
- Supabase login rules and email texts. They stay a command by hand.

## Capabilities

### New Capabilities

- `landing-page`: where the landing page lives, what it must fulfil, and how it reaches visitors.
- `auto-deploy`: what is checked, when it is deployed, and what GitHub may do.

### Modified Capabilities

None.

## Impact

- Google Cloud: an account `deployer` that only this GitHub repository can use, only from `main`. Two more stored keys, about 0.12 dollars a month.
- Cloudflare: a second free Worker and a token that may edit Workers.
- GitHub: about 40 minutes of the 2,000 free minutes a month for each change of the app, a few for the landing page.
