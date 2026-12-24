# Design

## Context

See proposal.md for the motivation. What shapes the approach:

- The API has no table access of its own. Reads run as the signed-in user under RLS; other writes go through `app_private` functions.
- Nothing may depend on a server that is always on, so there are no timers.
- `interviews` already holds a candidate and an organization, and only tests create rows.
- `infra/storage/lifecycle.json` deletes every file in the bucket after 90 days.
- The engine accepts 4 to 12 questions and refuses blank or repeated skills. It can fetch a resume from a link.
- No bucket and no production data exist yet.

## Goals / Non-Goals

**Goals:** a ranking that is fair within a job, access rules that hold in the database, and one place where a recruiter reviews an applicant.

**Non-Goals:** comparing candidates between jobs, and deciding when the engine prepares questions.

## Decisions

**1. Three tables.** `jobs`, `applications` (one per job and candidate) and `interview_results` (one per interview). `interviews` gains a required, unique `application_id`. Its candidate and organization stay, because the recording rules use them; a composite foreign key keeps them equal to those of the application. Putting everything on `interviews` was rejected, since an application exists before any interview.

**2. The link is the job's random UUID.** The public page reads one job through a function that returns only the title, description and organization of an open job. A readable address with the job title was rejected: it can be guessed and adds a second identifier.

**3. Job rules match the engine.** The skill rules are repeated in `packages/contracts`, for the API and the form, so that a recruiter sees the problem when saving, not when the first interview is prepared. Description, skills and question count lock on the first approval, under a row lock on the job.

**4. A resume is uploaded to a waiting folder, then copied.** The browser sends the file straight to `resume-uploads/<user>/<id>` with a signed link, as recordings do. On submit the API checks the size and the content (the start of a PDF, the start and the file list of a DOCX), and copies exactly the version it checked to `resumes/<job>/<application>` inside storage. The job folder lets a job deletion find every file. The old link cannot reach that copy. Storage deletes the waiting folder after a day. Sending files through the API was rejected, because it would pass every file through the web and API servers.

**5. Lifecycle rules get a folder.** Both 90 day rules apply only to `recordings/`, and a new 1 day rule applies to `resume-uploads/`. Nothing deletes `resumes/` by age. A recording part that arrives through an old link after its job was deleted goes with the 90 day rule.

**6. Results store the engine's assessment as it is.** Score, points, level and finished are columns for sorting, and the questions are JSON checked by a schema in `packages/contracts`. The function that stores a result exists in this change and is used by tests; the next change calls it.

**7. The database ranks.** One query with `rank()` runs as the recruiter, so RLS applies, and returns pages of 50. It ranks only finished, scored and not withdrawn interviews. Sorting in the browser was rejected because it needs every row.

**8. Status by hand is separate from progress.** `applications.status` changes only through one function that needs a recruiter. Progress, such as "not started", is worked out from the interview and result, never stored, so the two cannot disagree.

**9. Hide first, then delete.** Withdrawing or deleting a job commits before files are removed, as in the recording change. Job rows are deleted only after their files are gone, so a failed deletion can be found and repeated. The repeat runs when the job list or the candidate's dashboard is opened.

**10. Shared storage code moves.** Link signing, retry and removal move from the recording adapter to `apps/api/src/storage`, and both features use it. A second copy was rejected.

**11. One application page.** `/admin/applications/:id` replaces `/admin/interviews/:id` and shows the score before the video, as decided in the recording change.

## Risks / Trade-offs

- [Resumes have no end date if nobody deletes the job] -> The owner chose this. Candidates can withdraw at any time, and the lawyer who reviews the consent text should review this notice too.
- [Candidates are not told by email that they were approved] -> The dashboard shows it and recruiters have the email address. Emails need their own mail service and are a separate change.
- [Every candidate waits for a recruiter] -> The owner chose this. It also limits AI cost.
- [A resume can bias the recruiter before the interview] -> The score does not use the recruiter's opinion, and every status change is logged.
- [An uploaded file can be harmful] -> Only PDF and DOCX are accepted and files are downloaded, never shown in our page. There is no virus scan.
- [Small score differences look exact] -> The page says that the ranking is an aid, and shows level and reasons beside the score.
- [Groq receives the resume text] -> The next change must prepare questions only after the candidate has given consent.

## Migration Plan

Add the migration, then the API, then the web pages. The migration requires that `interviews` is empty, which is true everywhere today, and stops if it is not. Apply the new lifecycle file when the bucket is created. To roll back, remove the pages and routes; the tables can stay.
