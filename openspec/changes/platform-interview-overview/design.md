# Design

## Context

Row Level Security hides interviews, applications, jobs and results from platform admins. The API reads as the signed-in user, so its recruiter addresses follow the same rules. See proposal.md for the motivation.

## Goals / Non-Goals

**Goals:** one read-only overview for platform admins, with as little personal data as it needs.

**Non-Goals:** support tools, exports, editing.

## Decisions

**1. Two functions in `app_private` instead of new policies.** A policy opens whole rows, and other policies build on it: a readable interview also opens its consent. A function returns only the listed columns. It checks in the database that the caller is an active platform admin, so a mistake in the API alone opens nothing. Signed-in users cannot call it.
Not chosen: a policy for platform admins on each table.

**2. Left out:** phone, resume, recording, transcript and the reasons of the AI, which repeat what the candidate said. The consent text for a job names only recruiters of the hiring organization.

**3. Withdrawn applications and deleted jobs are hidden,** as they are for recruiters. A withdrawn interview is listed without a score, because the score is deleted.

**4. The audit entry is written before data is returned.** If it cannot be stored, the request fails. The entry of the list holds which filters were used, but not the searched text, which can be a name.

**5. Dates of the filter are days in India,** where the candidates and the recruiters are.

**6. The function reads all interviews for each request.** That is fine for thousands. Above that the filters have to move into the function.

## Risks / Trade-offs

- [The consent texts do not name platform admins] -> Only the listed fields are shown. A lawyer decides whether the texts need a new version.
- [One account sees all organizations] -> Read-only, logged, and another platform admin can disable the account.
