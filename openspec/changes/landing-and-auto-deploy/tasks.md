# Tasks

## 1. Landing page

- [x] 1.1 Starter with a first page, checks and settings for Cloudflare. Verify: a copy of the folder outside this repository builds and passes its checks
- [x] 1.2 README as a brief for the builder. Verify: every command in it was run

## 2. Deploy commands

- [x] 2.1 Commands for the landing page, the database, the setup of GitHub and everything that changed, with keys from Secret Manager. Verify: a dry run against the live database and of publishing the page; the rest with 3.2 and 3.3

## 3. GitHub

- [x] 3.1 Workflows for the app and the landing page. Verify: a linter for workflows finds nothing
- [ ] 3.2 The owner creates the Cloudflare token and agrees to the setup. Run it. Verify: Google refuses a login from another branch
- [ ] 3.3 First runs. Verify: checks pass on GitHub, the landing page loads at its preview address, and the live commit is the pushed one

## 4. The finished page

- [ ] 4.1 The owner approves the page and decides about the old website. Verify: `nexhire.space` shows the new page, and mail to the domain still arrives
