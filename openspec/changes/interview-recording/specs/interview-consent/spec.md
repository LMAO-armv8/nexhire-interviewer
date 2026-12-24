# Spec Delta

## Purpose

Makes sure that a candidate knows and accepts what happens to their voice, face and words before an interview, and can change their mind later.

## ADDED Requirements

### Requirement: Consent comes before anything is captured
The system SHALL NOT turn on the camera or microphone, record, or allow an interview to start until the candidate has given consent for that interview.

#### Scenario: No consent yet
- **WHEN** a candidate without consent asks to start recording their interview
- **THEN** the request fails with status 409 and nothing is stored

#### Scenario: Candidate does not agree
- **WHEN** the candidate chooses not to agree
- **THEN** the interview does not start and the page tells them to contact the hiring team

### Requirement: Consent says what happens to the data
The consent text SHALL be in simple English and SHALL state every point listed in the scenario before the candidate can agree.

#### Scenario: Content of the text
- **WHEN** the consent page is shown
- **THEN** it says that the interviewer is an AI, that voice and camera are recorded, that recruiters of the organization can see the recording and scores, that people make the hiring decision, that recordings are deleted after 90 days, and how to withdraw
- **AND** it names LiveKit, Groq, Soniox, Google Cloud and Supabase and what each one receives

### Requirement: Consent is an active choice
The candidate SHALL agree through an unticked checkbox and a button, and leaving the page SHALL NOT count as consent.

#### Scenario: Checkbox not ticked
- **WHEN** the candidate has not ticked the checkbox
- **THEN** they cannot continue

### Requirement: Consent is kept as proof
The system SHALL store which text version was accepted, by whom and when. A stored consent SHALL NOT be edited or replaced.

#### Scenario: The text changes later
- **WHEN** a new version of the text is published
- **THEN** earlier consents still point to the version that was accepted

#### Scenario: Outdated page
- **WHEN** a candidate submits a version that is no longer current
- **THEN** the request fails and the current text is shown

### Requirement: Candidate can withdraw
The candidate SHALL be able to withdraw consent at any time. This SHALL delete the recordings, answers and scores of that interview, block new ones and mark the interview as withdrawn.

#### Scenario: Withdraw after the interview
- **WHEN** a candidate withdraws consent for a recorded interview
- **THEN** its recordings can no longer be opened, their files are deleted, and the withdrawal time is stored

#### Scenario: File deletion fails
- **WHEN** storage cannot be reached during a withdrawal
- **THEN** access is blocked at once, the candidate is told that deletion is pending, and the next request for that interview tries again

### Requirement: Who may see and give consent
Only the candidate of an interview SHALL be able to give or withdraw its consent. The candidate and recruiters of its organization SHALL be able to read the consent status, and nobody else.

#### Scenario: Another candidate or organization
- **WHEN** a different candidate, or a recruiter of a different organization, requests the interview
- **THEN** the response is 404, the same as for an interview that does not exist
