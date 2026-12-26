# Design

## Decisions

**1. The landing page is static and stands alone.** Cloudflare serves static files for free and without a server that wakes up. The folder has its own settings and imports nothing from `packages/`, so a builder needs neither our code nor our keys.

**2. Own preview address first.** `nexhire.space` shows a WordPress site for job training with its own pages. A route for `nexhire.space/*` would hide all of them at once. So the page starts at `landing.nexhire.space`. The switch is one line in `apps/landing/wrangler.json`, and removing the line brings the old site back, because its server and the DNS entries stay as they are. Mail is not touched. The owner asked for the switch on 2026-12-26.

**3. GitHub gets no key.** It proves to Google who it is, and gets a login for one hour as `deployer`. Google accepts only this repository of this owner, only `main`, and only a push or a start by hand. All other keys are read from Secret Manager with that login. The alternative, keys in GitHub, means more copies of each key.

**4. A database address instead of a Supabase token.** A Supabase token opens every project of the owner. The address opens only this database.

**5. Only what changed.** The commit that is live is the name of the image on Cloud Run. The interviewer is deployed only when `engine/` differs from it, because that ends its waiting program. It goes before the services: if it fails, the live commit stays the old one and the next run tries again.

**6. Two workflows.** A change of the landing page neither waits for the calls in the browser tests nor deploys the app.

## Risks

- [Anyone who may push to `main` deploys to real users] -> GitHub protects branches of private repositories only on a paid plan. A builder gets the folder, not access to the repository.
- [The call tests have fixed waiting times and need much memory] -> They have never run on GitHub's computers. The first runs decide whether they can stay a condition for the deploy.
- [A migration runs before the new code] -> As today, each migration must work with the code that is live.
