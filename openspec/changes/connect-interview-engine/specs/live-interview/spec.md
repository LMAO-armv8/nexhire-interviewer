# Spec Delta

## Purpose

Lets a candidate take the approved interview by voice, in one sitting, without losing answers to a reload or a weak connection.

## ADDED Requirements

### Requirement: Questions are prepared only after consent
The system SHALL send the resume and the job to the engine only after the candidate has given consent, and SHALL prepare each interview once.

#### Scenario: No consent
- **WHEN** a candidate without consent asks to prepare the interview
- **THEN** the request fails with status 409 and nothing is sent to the engine

#### Scenario: Page is loaded again while preparing
- **WHEN** the candidate reloads the page during preparation
- **THEN** the page keeps waiting for the same preparation and no second one is started

#### Scenario: Preparation fails
- **WHEN** the engine or the resume file cannot be reached
- **THEN** the page says that the interview is not ready and offers to try again, and the interview is not lost

#### Scenario: Resume has no readable text
- **WHEN** the resume opens but has no text, for example a scanned page
- **THEN** the interview is prepared from the job alone, and the recruiter sees that the resume could not be read

### Requirement: Only the candidate can join
Permission to join a call SHALL be given only to the candidate of that interview, only while it is open, prepared and being recorded. It SHALL work for that one call, for at most 10 minutes, and SHALL allow sending the microphone only.

#### Scenario: Someone else
- **WHEN** another candidate, a recruiter or a platform admin asks to join
- **THEN** no permission is given

#### Scenario: Recording is not running
- **WHEN** the candidate asks to join before the recording has started
- **THEN** the request fails with status 409

#### Scenario: Camera
- **WHEN** a browser with this permission tries to send its camera into the call
- **THEN** the call server refuses it

### Requirement: The recording has both voices
Every part of the recording made during the call SHALL contain the interviewer's voice, also after a reload or a changed camera.

#### Scenario: Camera is changed during the call
- **WHEN** the camera is lost and recording continues as a new segment
- **THEN** the new segment also has the interviewer's voice, and the interviewer hears the candidate's new microphone

#### Scenario: Recording stops early
- **WHEN** the recording stops because the connection is too slow
- **THEN** the call goes on and the interviewer still hears the candidate

### Requirement: A short break does not end the interview
If the candidate leaves the call without finishing, the interview SHALL wait 5 minutes. A return within that time SHALL continue at the question that was open.

#### Scenario: Reload
- **WHEN** the candidate reloads the page after two answers and continues
- **THEN** both answers are kept and the third question is asked

#### Scenario: Candidate does not come back
- **WHEN** the candidate stays away for more than 5 minutes after at least one answer
- **THEN** the interview ends, the given answers are scored, and the recruiter sees it as not finished

#### Scenario: Nothing was answered yet
- **WHEN** the candidate stays away for more than 5 minutes before the first answer
- **THEN** the interview stays open and can be started again

#### Scenario: Interviewer fails
- **WHEN** the interviewer drops out because of a technical fault
- **THEN** the page says so and offers to connect again, another interviewer comes into a new call, and the interview goes on at the open question

### Requirement: The interview ends in a clear way
The interview SHALL end when all questions are answered, when the candidate asks to stop, or after 20 minutes in one call. The page SHALL then save the recording and show that the interview is over, without a click.

#### Scenario: Last answer
- **WHEN** the interviewer has said goodbye after the last question
- **THEN** the call closes, the recording is saved and the page thanks the candidate

#### Scenario: Candidate presses Finish
- **WHEN** the candidate confirms "Finish the interview" during the call
- **THEN** the call ends at once and the given answers are scored

#### Scenario: The interviewer is not told that the call was closed
- **WHEN** the call is closed and the message about it does not reach the interviewer
- **THEN** the interviewer asks the call server, and the given answers are scored

### Requirement: Problems are explained in simple words
The page SHALL say in simple English when the interviewer is joining, when the connection is lost, and when no call can be started.

#### Scenario: Interviewer needs time to join
- **WHEN** the candidate has joined and the interviewer has not
- **THEN** the page says that the interviewer is coming, and after 60 seconds offers to try again

#### Scenario: No call possible
- **WHEN** the call service refuses new calls, for example because the monthly limit is used up
- **THEN** the page asks the candidate to come back later and the interview stays open
