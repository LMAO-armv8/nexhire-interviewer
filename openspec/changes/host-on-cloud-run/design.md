# Design

## Context

Four programs exist: the web app, our API, the engine's API and the interviewer (a LiveKit worker). The first three answer requests. The interviewer is different: it must keep a connection open to LiveKit to receive calls, and one call lasts about 10 minutes. See proposal.md for the motivation.

Facts from the providers' pages, read on 2026-12-25:

| Topic | Fact |
|---|---|
| LiveKit Cloud, free plan | 1 hosted agent, 5 calls at a time, 1,000 agent minutes a month, then new calls fail. Stops when idle, and starts in 10 to 20 seconds |
| LiveKit Cloud, regions for agents | us-east, eu-central, ap-south (Mumbai) |
| LiveKit Cloud, next plan | $50 a month, 5,000 minutes, kept warm |
| Cloud Run services | Free each month: 180,000 vCPU-seconds, 360,000 GiB-seconds, 2 million requests |
| Cloud Run worker pools | Do not scale by themselves, so one would always run |
| Supabase, free plan | Pauses after 1 week without use. Direct database address needs IPv6. The session pooler works with IPv4 |
| Supabase, built-in email | 2 messages an hour, and only to members of the Supabase team |
| Secret Manager | 6 active versions free, then about $0.06 a month each |
| Artifact Registry | 0.5 GiB free, then about $0.10 per GiB a month |

## Goals / Non-Goals

**Goals:** no fixed monthly cost, no public API, no key in an image, one command to deploy.

**Non-Goals:** more than 5 interviews at a time, several regions, no waiting time after a pause.

## Decisions

**1. The interviewer runs on LiveKit Cloud.** It is the only choice found that stops when idle without us building a starter. The consent text already says that LiveKit runs the interviewer.
Not chosen: a Cloud Run worker pool (always one container running), a small virtual machine (fixed cost and upkeep), our own starter that wakes a Cloud Run job for each call (more code, and slower).

**2. The web app and the API are two containers of one Cloud Run service.** The web app receives the visitors and reaches the API at 127.0.0.1. So the API has no address, no network needs to be set up, and exactly one proxy, Google's, stands in front.
Not chosen: a second service behind a private network (more to set up, two hops for the visitor's address) or a public API (README asks to keep it private).
Price: both grow together. That is fine at this size, and splitting them later changes only settings.

**3. The engine's API is a service of its own.** The interviewer on LiveKit Cloud must reach it to save answers and to start scoring, so it needs a public address. The internal secret protects it, as today. It needs more memory than our API, and starts only for preparing and scoring.

**4. Two service accounts.** The first, for the web app and API, may use the bucket and its own secrets. The second, for the engine, may read its own secrets only. The engine gets resumes through links that work for 5 minutes, as today.

**5. Database through Supabase's session pooler,** because Cloud Run has no IPv6 by default and it behaves like the direct connections that our tests use. The pool is small on the free plan. The number of connections per container becomes a setting, and containers are limited, so that API, engine and interviewer together stay below it. The exact limit is read from the project before the numbers are set. Certificates are checked.

**6. Limits.** At most 2 containers for each service. Request time limit 300 seconds, because preparing and scoring take up to 4 minutes. CPU only while a request is open.

**7. Settings as files, one small deploy tool.** `infra/cloud-run/*.yaml` hold everything but secrets. `tools/deploy` builds the images with Docker on the owner's computer, stores them in Google's image store and applies the files. Cloud Run moves visitors to a new version only after it has started. The interviewer is deployed with LiveKit's own tool.
Not chosen: Terraform. It adds a state file and a tool for two services and one bucket. It can be added later.

**8. The address is known before the first deployment** (`SERVICE-PROJECTNUMBER.asia-south1.run.app`), so `WEB_ORIGIN`, the bucket's CORS rule and Supabase's redirect addresses could be set once. Decision 10 replaces it as the address for people.

**10. The own address is a small Cloudflare Worker** (`infra/cloudflare`) that passes requests on to Cloud Run. Cloud Run has no domain mapping in Mumbai. The free plan allows 100,000 requests a day and sets no time limit for a request. Cloud Run then sees Cloudflare as the visitor, so the Worker names the real one and proves itself with a key that only it and the API have. The Cloud Run address stays public, and without the key nothing changes there.
Not chosen: a Google load balancer (fixed monthly cost), Firebase Hosting (removes our login cookies and stops requests after 60 seconds).

**9. The Dockerfile of the engine moves to `engine/`.** LiveKit builds from the Dockerfile in the root of the given folder, and ours needs `engine/` as its folder.

## Cost at 100 ten-minute interviews a month

Hosting is estimated at about $1 or less a month. It assumes about 900 vCPU-seconds on Cloud Run for each interview, which is 90,000 of the 180,000 free ones, and all agent minutes of LiveKit's free plan. This has not been measured; task 6.3 measures it. Groq, Soniox and stored recordings come on top.

## Risks / Trade-offs

- [LiveKit's free minutes end at about 100 interviews] -> New calls fail and interviews stay open. Moving to the $50 plan needs no code change.
- [The size of LiveKit's machines is not published on the pages read, and our interviewer passes the library's memory warning on Windows] -> Task 4.2 measures one call there before anything else depends on it. If it does not fit, stop and choose again.
- [Supabase's free project pauses after a week without use] -> Login then fails until the owner restarts it in the dashboard. The $25 plan avoids it but passes the cost target.
- [Starting after a pause takes time] -> The first page may need some seconds, and the interviewer up to 60. The page says so already.
- [The engine's address is public] -> Every data address needs the secret. Task 3.3 checks each one from outside.
- [Groq's limit of the current account is 8,000 tokens a minute] -> Two skills already pass it. Hosting works, but several candidates at once will not. This is a separate change.

## Migration Plan

Nothing runs in the cloud today, so there is nothing to move. Order: accounts and database, bucket, engine, interviewer, web app and API, then one interview by hand. Going back moves visitors to the version before. Database changes are only added, never taken back.
