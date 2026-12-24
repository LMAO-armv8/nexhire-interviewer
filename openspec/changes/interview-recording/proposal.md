# Proposal

## Why

Recruiters need to check an AI score against what was really said, and candidates must agree before their voice, face and words are recorded and sent to outside services. Neither exists today.

## What Changes

- Before an interview the candidate sees one plain-language consent for the AI interview and the recording. Without it the interview does not start, and the candidate is told to contact the hiring team.
- The candidate's browser records both voices and the camera, and uploads short parts during the call. A closed tab loses about the last 10 seconds.
- Recordings are private. Recruiters of the organization open them through links that work for 5 minutes, and each opening is logged.
- Recordings are deleted automatically 90 days after they are made. Scores and reasons stay.
- A candidate can withdraw consent. This deletes the recording and closes the interview.
- A small `interviews` table is added, because consent and recordings need something to belong to.

Out of scope:

- Creating interviews from jobs and applications. Until that module exists, only tests create them.
- The live call itself. The recorder takes the interviewer's audio as an input, and the call page connects it later.
- Transcoding, captions and any analysis of video or faces.
- Creating the Google Cloud project and bucket. The steps are documented; the owner runs them.

## Capabilities

### New Capabilities

- `interview-consent`: what a candidate agrees to, how it is stored, and how it is withdrawn.
- `interview-recording`: how an interview is recorded, stored, opened and deleted.

### Modified Capabilities

None.

## Impact

- `supabase`: one migration with `interviews`, `interview_consents` and `interview_recordings`, their policies and functions.
- `apps/api`: new `interviews` feature and a Google Cloud Storage adapter. New dependency: `@google-cloud/storage`.
- `apps/web`: consent and recording page for candidates, playback component for recruiters.
- `tools/test-stack`: a local storage server for tests.
- Cost estimate for 100 ten-minute interviews a month: about 5 GB of new video a month and 15 GB held at once, well under 1 dollar a month of storage. Nothing runs when idle.
