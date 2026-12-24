# Spec Delta

## Purpose

Orders the interviewed applicants of one job so that recruiters know whom to review first, and shows why. People make every decision.

## ADDED Requirements

### Requirement: Rank by interview score within one job
Applicants with a finished and scored interview SHALL be ranked by their score, highest first, only against applicants of the same job. Equal scores SHALL share a rank.

#### Scenario: Equal scores
- **WHEN** four applicants score 80, 65, 65 and 40
- **THEN** their ranks are 1, 2, 2 and 4

#### Scenario: Long list
- **WHEN** a job has more applicants than fit on one page
- **THEN** ranks are counted over all of them, not per page

### Requirement: Missing results are not low results
Applicants without a finished and scored interview SHALL be listed after the ranked ones, without a rank, with the reason: not approved, not started, not finished, waiting for a score, or consent withdrawn.

#### Scenario: Interview was cut off
- **WHEN** an interview ended before its last question and has a score of 12
- **THEN** the applicant is shown as not finished, without a rank, and the score is marked as partial

#### Scenario: Finished but not scored
- **WHEN** an interview is finished and has no result yet
- **THEN** the applicant is shown as waiting for a score, not as 0

#### Scenario: Consent withdrawn
- **WHEN** a candidate withdraws consent after the interview was scored
- **THEN** the applicant has no rank and the score is no longer shown

### Requirement: Recruiters see the reasons
For each scored interview the application page SHALL show the score, the level reached and every question's skill, level, score, points and evidence, above the recording.

#### Scenario: Checking a result
- **WHEN** a recruiter opens a scored application
- **THEN** the points of the listed questions add up to the total shown

### Requirement: Only a person decides
Only a recruiter of the organization SHALL be able to set the status New, Shortlisted, Rejected or Hired. A score, a rank or the end of an interview SHALL NOT change it. The page SHALL say that the ranking is an aid for review.

#### Scenario: Lowest score
- **WHEN** an applicant scores 0
- **THEN** the status stays as it was

#### Scenario: Status is changed
- **WHEN** a recruiter sets a status
- **THEN** the page shows who set it and when, and the audit log holds the old and new status

#### Scenario: Rejected applicant
- **WHEN** a recruiter sets Rejected
- **THEN** the rank and score stay visible and the status can be changed back

### Requirement: Candidates do not see scores
Scores, ranks, reasons and the recruiter's status SHALL be readable only by recruiters of the organization.

#### Scenario: Candidate asks for the result
- **WHEN** a candidate requests their own application or interview
- **THEN** the answer contains no score, rank, reason or status

### Requirement: Results cannot be changed by users
A result SHALL be stored only by the server, only for a completed interview, and once. No signed-in user SHALL be able to create, change or delete one.

#### Scenario: Second result
- **WHEN** a result arrives for an interview that already has one
- **THEN** the first result stays

#### Scenario: Result after withdrawal
- **WHEN** a result arrives for a withdrawn interview
- **THEN** it is not stored
