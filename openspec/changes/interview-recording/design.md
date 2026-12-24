# Design

## Context

See proposal.md for the motivation. What shapes the approach:

- The API has no table access of its own. Reads run as the signed-in user under RLS; writes that need more go through `app_private` functions.
- Cloud Run must scale to zero, so no job may depend on a server that is always on.
- Jobs, applications and the live call do not exist yet.
- New API features use the four layers in README.md.

## Goals / Non-Goals

**Goals:** little loss when a tab closes, no video traffic through our API, no fixed cost.

**Non-Goals:** editing or converting video, and perfect seeking in the player.

## Decisions

**1. The browser uploads straight to storage.** The API only hands out signed links. Sending video through Cloud Run was rejected: it costs compute and memory for every minute of video.

**2. Each part is its own file, joined later.** With one long resumable upload, nothing can be played until the upload is finished, so a closed tab needs repair. Separate files are safe as soon as they arrive. Google Cloud Storage joins up to 32 files per request without downloading them, so 150 parts need two rounds. After joining, the parts are deleted.

**3. Joining happens on request, not on a timer.** The browser asks for it at the end. If it never does, the first recruiter who opens the recording triggers it, once no part has arrived for 2 minutes. The list of files in storage is the truth, so the database keeps no row per part. The browser reports how many parts it recorded; when it could not, for example after a reload, the segment is marked incomplete because its end may be missing.

**4. Storage deletes by age.** A bucket rule deletes objects older than 90 days. A joined file is a new object, so it also carries the recording time as its custom time, and a second rule counts from that. Without it, a file joined on day 89 would live until day 179. The API also refuses links from `expires_at`, because storage may take a day or more to apply the rule. Storage soft delete, which is on by default and keeps deleted files for 7 days, must be off. A scheduled job was rejected: more to run and to fail.

**5. A reload starts a new segment.** A restarted recorder writes a new file header, so its data cannot be appended to the earlier file. Paths are `recordings/<interview>/<segment>/<part>`.

**6. Sound is mixed in the browser.** Web Audio joins the microphone and the interviewer's audio stream into one track beside the camera. Target: 640 by 360, 15 frames a second, about 500 kbit/s, near 40 MB for ten minutes. The recorder accepts any audio stream, so tests use a tone and the call page can pass the LiveKit track later. LiveKit's own recording was rejected because it is billed per minute.

**7. A small `interviews` table now.** Columns: `id`, `candidate_id`, `organization_id`, `status` (`PENDING`, `IN_PROGRESS`, `COMPLETED`, `WITHDRAWN`) and times. The jobs module extends it. There is no public way to create a row in this change. Doing jobs first was rejected because the agreed order puts recording first.

**8. Consent text lives in `packages/contracts` with a version.** The API and the page use the same text. Old versions stay in the file. The database stores the version, the user and the time.

**9. One storage port.** `application` defines `RecordingStorage` (upload link, list, join, read link, delete). `infrastructure` implements it for Google Cloud. Tests run the same adapter against `fake-gcs-server`.

**10. Withdrawing blocks first, then deletes.** The database change commits before files are deleted, so a storage failure cannot leave a recording open. An upload link from just before the withdrawal can still add a file, so files are deleted again on later requests until such links have expired.

## Risks / Trade-offs

- [Seeing a face can bias recruiters] -> The owner chose camera recording. Video is never scored, and the score with its reasons is shown before the video.
- [Requiring recording excludes people who refuse or have no camera] -> They are sent to the hiring team, who need another way to interview them.
- [Slow connections cannot keep up with video] -> Parts wait in memory and are retried. If the queue passes 50 MB, the recording stops, is marked incomplete, and the interview goes on.
- [Browser recordings have no index, so jumping to a time can be slow] -> Accepted for now.
- [Safari records MP4, other browsers WebM] -> The type is stored per segment. Automated tests cover Chrome only; Safari needs a manual check.
- [The local storage server does not check signatures] -> Expired and altered links must be tested once on a real bucket before launch.
- [Privacy law sets rules for consent text] -> The text is a draft until a lawyer has reviewed it.

## Migration Plan

Add the migration, then the API, then the web page. The API starts without storage settings, and recording requests then fail with a clear error. To roll back, remove the page; stored files still expire.
