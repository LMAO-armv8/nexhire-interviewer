# Spec Delta

## Purpose

Keeps what the engine knows about a candidate private and deletable, and brings every score to the ranking without losing or changing it.

## ADDED Requirements

### Requirement: Only our server reaches the engine
Every engine address that reads or changes interview data SHALL refuse requests without the internal secret. The browser SHALL never get the secret or the engine's address.

#### Scenario: Reading a session without the secret
- **WHEN** someone requests a session or a trace of the engine without the secret, even with a correct identifier
- **THEN** the answer is 401 and contains no data

#### Scenario: Secret is not configured
- **WHEN** the engine is set up with a database but without the secret
- **THEN** it does not start

### Requirement: The engine reaches only its own data
The engine's database login SHALL be able to read and change prepared questions, transcripts and scorecards, and nothing else. No signed-in user SHALL be able to read or change them directly.

#### Scenario: Engine login reads accounts
- **WHEN** the engine's login queries users, applications or recordings
- **THEN** the database refuses

#### Scenario: Recruiter or candidate
- **WHEN** a signed-in user queries the engine's data through the database interface
- **THEN** nothing is returned

### Requirement: Scores arrive by themselves
When scoring ends, the score SHALL be stored as the result of the interview, once, and the interview SHALL count as completed even if the candidate's browser was closed.

#### Scenario: Tab closed after the goodbye
- **WHEN** the candidate closes the tab before the page has finished the interview
- **THEN** the score still appears in the ranking

#### Scenario: Score is faster than the last upload
- **WHEN** the score is stored while the browser still sends the last recording parts
- **THEN** those parts are accepted for up to 5 minutes and the recording is complete

#### Scenario: Scoring runs twice
- **WHEN** the same interview is scored again
- **THEN** the first result stays

### Requirement: Failed scoring can be repeated
A recruiter of the organization SHALL be able to start scoring for an interview that has ended or has been silent for 10 minutes and has no result. Candidates, other organizations and platform admins SHALL NOT.

#### Scenario: Scoring had failed
- **WHEN** a recruiter presses "Score now" and the engine works again
- **THEN** the saved answers are scored and the result is shown

#### Scenario: No answers
- **WHEN** the interview has no answers
- **THEN** the page says "No answers" and shows no score, not 0

#### Scenario: Interview is still running
- **WHEN** a recruiter asks for a score during the call
- **THEN** the request fails with status 409

### Requirement: Withdrawal deletes answers and scores
Withdrawing consent or the application SHALL end a running call and delete the transcript, the prepared questions and the score, together with the recording. Nothing SHALL be stored for that interview afterwards.

#### Scenario: Withdrawal during the call
- **WHEN** the candidate withdraws while the interviewer is speaking
- **THEN** the call closes, and what the interviewer sends afterwards is not stored

#### Scenario: Call service cannot be reached
- **WHEN** the call cannot be closed during a withdrawal
- **THEN** the data is deleted all the same, and the call ends by its own time limit

#### Scenario: Job is deleted
- **WHEN** a recruiter deletes a job
- **THEN** the engine's data of all its interviews is deleted with it

### Requirement: The consent text matches
A new version of the consent text SHALL say that LiveKit runs the interviewer and gets the sound and text of the call, that answers and scores stay until the job is deleted or the candidate withdraws, and that withdrawing deletes them.

#### Scenario: New candidate
- **WHEN** a candidate opens the consent page after this change
- **THEN** the new version is shown, and consents given earlier still point to the earlier version

### Requirement: The call service keeps no copy
The interviewer SHALL turn off the call service's own recording of sound, transcripts and traces for every call.

#### Scenario: Setting in the call service is on
- **WHEN** recording of agent sessions is turned on in the call service's project
- **THEN** interviews are still not recorded there
