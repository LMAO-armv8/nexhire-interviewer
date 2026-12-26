# Design

## Context

Row Level Security hides interviews, applications, jobs and results from platform admins. The API reads as the signed-in user, so its recruiter addresses follow the same rules. See proposal.md for the motivation.

## Goals / Non-Goals

**Goals:** one read-only overview for platform admins, with as little personal data as it needs.

**Non-Goals:** support tools, exports, editing.

## Decisions

**1. Two functions in `app_private` instead of new policies.** A policy opens whole rows, and other policies build on it: a readable interview also opens its consent. A function returns only the listed columns. It checks in the database that the caller is an active platform admin, so a mistake in the API alone opens nothing. Signed-in users cannot call it.
Not chosen: a policy for platform admins on each table.

**2. Left out:** phone, resume, transcript and the reasons of the AI, which repeat what the candidate said.

**3. Withdrawn applications and deleted jobs are hidden,** as they are for recruiters. A withdrawn interview is listed without a score, because the score is deleted.

**4. The audit entry is written before data is returned.** If it cannot be stored, the request fails. The entry of the list holds which filters were used, but not the searched text, which can be a name.

**5. Dates of the filter are days in India,** where the candidates and the recruiters are.

**6. The function reads all interviews for each request.** That is fine for thousands. Above that the filters have to move into the function.

**7. Recordings need a consent text that names platform admins.** The user asked for the videos on 2026-12-26. Until then candidates agreed that recruiters see them, and nobody else was named, so earlier recordings stay closed. New texts name the administrators. The database compares the date in the stored version, because a consent cannot be changed later.
Not chosen: opening all recordings, which breaks what earlier candidates agreed to.

## Risks / Trade-offs

- [The texts before 2026-12-30 do not name platform admins] -> For those interviews only the listed fields are shown. A lawyer decides whether that is allowed.
- [A later consent text could forget the administrators] -> A test fails when one does.
- [One account sees all organizations] -> Read-only, logged, and another platform admin can disable the account.
