# Proposal

## Why

Recruiters open interviews whose video ends early, although the candidate finished the interview. Tests against the API of 2026-12-26 showed how it is lost:

- After the interview the browser waited 60 seconds for the upload and then finished. The server joined what had arrived, deleted the parts and refused the rest. The candidate was thanked as if all were well.
- A recruiter who opened the recording during a pause of 2 minutes closed it while the interview was still running. The next part was refused.
- Parts that were not sent yet existed only in the memory of the page, so a reload or a closed tab lost them.

Nothing on the server compared what arrived with what was recorded.

## What Changes

- The browser keeps a copy of every part until the server confirms the whole segment, and sends the rest later when the page was closed.
- The server confirms only after it has compared the size of every part in storage, joined them, and read the joined file.
- The interview ends and is scored without waiting for the video.
- Opening a recording never closes it. Parts are deleted only when all of them are in the joined file.
- Recruiters see a status before they open a recording.
- WebM files get their length written into the header, so that the player shows it and can jump.

Out of scope:

- Converting videos on a server. It costs more than it helps.
- Reading the length of MP4 files, which only Safari records.
- Getting back video that was lost before this change. The parts were deleted then.

## Capabilities

### Modified Capabilities

`openspec/specs` is still empty. `interview-recording` was introduced by the change `interview-recording`.

## Impact

- One migration: new columns and functions. It deletes no row. The version before keeps working on it during a deployment.
- `apps/api/src/interviews`, `apps/api/src/storage`, `packages/contracts`, `apps/web`.
- For up to 2 days a copy of the video can stay on the candidate's computer.
