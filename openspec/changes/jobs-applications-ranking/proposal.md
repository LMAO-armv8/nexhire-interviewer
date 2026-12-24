# Proposal

## Why

Consent, recording and scoring exist, but nobody can create an interview: there are no jobs to apply for and no place where recruiters compare applicants.

## What Changes

- Recruiters create jobs with a description and the skills to test, and share a link to the job page. There is no public list of jobs.
- Candidates open the link, sign in or register, and apply with a resume (PDF or Word).
- A recruiter reads the resume and approves the AI interview for each candidate. Approval creates the interview, which then appears on the candidate's dashboard.
- Recruiters see the applicants of one job ranked by interview score, with the level reached and the reasons. Unfinished and unscored interviews are listed apart, without a rank.
- Recruiters set a status by hand: New, Shortlisted, Rejected or Hired. No score ever changes it.
- Recruiters can see the profile of candidates who applied to their organization, and of nobody else.
- Resumes are kept until the job is deleted or the candidate withdraws the application.
- The recruiter's interview page is replaced by one application page: resume, score and reasons, then the recording.

Out of scope:

- Running the interview and its scoring. The next change calls the engine and stores real results. Until then only tests store results.
- Emails to candidates. The app sends only account emails today, so candidates see an approval on their dashboard, and recruiters see the candidate's email address.
- A second interview for the same application, and applying again after withdrawing.
- A public job list, search, resume scoring, notes and messages.

## Capabilities

### New Capabilities

- `job-posting`: how recruiters create, share, close and delete jobs, and what the public sees.
- `job-application`: how candidates apply and withdraw, who sees their data, and how an interview is approved.
- `candidate-ranking`: how the applicants of one job are ordered, explained and given a status.

### Modified Capabilities

None.

## Impact

- `supabase`: one migration with `jobs`, `applications` and `interview_results`, a link from `interviews` to its application, policies and functions.
- `apps/api`: new `jobs` and `applications` features. The Google Cloud adapter is shared with `interviews`. No new dependency.
- `apps/web`: public job page, candidate applications, recruiter pages for jobs, ranking and one application.
- `infra/storage/lifecycle.json`: today it deletes every file after 90 days. It must apply to recordings only, or resumes would disappear.
- Cost: resumes are at most 5 MB each, so storage stays far below 1 dollar a month. Nothing runs when idle.
