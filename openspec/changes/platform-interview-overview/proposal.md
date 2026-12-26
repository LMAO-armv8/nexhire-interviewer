# Proposal

## Why

Platform admins manage the accounts of all organizations, but they cannot see whether interviews take place, get stuck or stay without a score. They have to ask each organization.

## What Changes

- Platform admins get a page with the interviews of all organizations, the interviews without a job, applicants without an interview, and candidates who only registered.
- Each entry shows name, email, interview id, organization, job title, type, status, score, creation and completion date.
- Search, filters, counts, and numbers for each organization.
- The points of a scored interview can be opened. Every opening and every look at the list is in the audit log.
- The recording can be played if the candidate agreed to a consent text that names the administrators of the platform. The current texts do.

Out of scope:

- Resumes, phone numbers, transcripts and the written reasons of the AI. Candidates agreed that recruiters see those.
- Changing anything: no status, score or approval by a platform admin.
- New rights for recruiters or organization admins.

## Capabilities

### New Capabilities

- `platform-interview-overview`: what a platform admin sees of all interviews, and what stays closed.

### Modified Capabilities

None in `openspec/specs`, which is still empty. Until now platform admins saw no interviews at all, on purpose. The user asked for this change on 2026-12-26. The access rules of the tables stay as they are.

## Impact

- `supabase/migrations`: functions. No table, policy or stored row changes.
- `apps/api/src/platform`: three addresses. `apps/web`: one page and a link to it.
- Cost: none.
