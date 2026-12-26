# Spec Delta

## Purpose

Keeps a private, short-lived recording of each interview so that recruiters can check what was really said.

## ADDED Requirements

### Requirement: Both voices and the camera are recorded
A recording SHALL contain the candidate's camera, the candidate's voice and the interviewer's voice in one file, and the page SHALL show that recording is on.

#### Scenario: Normal recording
- **WHEN** a recording is played
- **THEN** it has a video track and an audio track in which both voices can be heard

#### Scenario: Camera or microphone is refused or missing
- **WHEN** the browser cannot provide a camera and a microphone, or cannot record
- **THEN** the recording does not start and the page explains in simple words how to fix it

### Requirement: Parts are uploaded during the interview
The browser SHALL upload the recording in parts of about 10 seconds while recording.

#### Scenario: Tab is closed
- **WHEN** the tab closes after 60 seconds of recording on a working connection
- **THEN** a recruiter can play at least the first 45 seconds

#### Scenario: Connection drops for a short time
- **WHEN** an upload fails and the connection comes back
- **THEN** the part is sent again and the recording has no gap

#### Scenario: A part never arrives
- **WHEN** a part is missing for good
- **THEN** the recording is playable up to that part and is marked incomplete

### Requirement: Page reload continues the recording
If the candidate reloads the page during an interview, recording SHALL continue as a new segment, and earlier segments SHALL be kept, up to 5 segments.

#### Scenario: One reload
- **WHEN** the page is reloaded once during a recording
- **THEN** the interview has two segments that play in order

### Requirement: A lost camera does not end the recording
If the browser ends the camera or microphone during a recording, for example because a device was unplugged for a moment, the page SHALL try to continue as a new segment, up to segment 3, so that a camera that keeps failing leaves segments for a reload. If that fails or segment 3 is lost, the interview SHALL go on and the page SHALL say that the recording has stopped.

#### Scenario: Camera comes back
- **WHEN** the camera is lost during a recording and can be opened again
- **THEN** recording continues as the next segment and the earlier one is kept and marked incomplete

#### Scenario: Camera keeps failing
- **WHEN** the camera is lost again and again
- **THEN** recording stops after segment 3, the interview goes on, and the candidate can still continue after a reload

### Requirement: Camera, microphone and sound are checked before the start
Before the interview starts or goes on after a reload, the candidate SHALL see the camera, SHALL be heard through the microphone and SHALL confirm hearing a test sound. The page SHALL let the candidate choose another camera or microphone. Nothing SHALL be recorded or sent during the check.

#### Scenario: Everything works
- **WHEN** the candidate has spoken and has confirmed the test sound
- **THEN** the interview can be started, and the browser does not ask for the camera again

#### Scenario: Nobody is heard
- **WHEN** the microphone works but the candidate has not spoken
- **THEN** the interview cannot be started, and the page asks the candidate to speak or to choose another microphone

#### Scenario: Microphone sends nothing
- **WHEN** a connected microphone sends no data at all for 5 seconds, for example a Bluetooth device. Chrome would end it after 15 seconds, and the recording with it
- **THEN** no segment starts, and the page names the microphone, says what to do and offers to try again

### Requirement: Uploads are limited
An upload link SHALL work only for one part of the candidate's own interview, for at most 10 minutes, and for at most 5 MB. A segment SHALL have at most 150 parts.

#### Scenario: Too many parts
- **WHEN** a candidate asks for a link beyond the last allowed part
- **THEN** the request fails with status 400

#### Scenario: Interview already closed
- **WHEN** a candidate asks for an upload link after their browser finished the interview, more than 5 minutes after the server completed it, or after a withdrawal
- **THEN** the request fails with status 409

### Requirement: Recordings are private
Recording files SHALL NOT be public. Only recruiters of the interview's organization SHALL be able to open a recording. Candidates, other organizations and platform admins SHALL NOT.

#### Scenario: Recruiter of the organization
- **WHEN** a recruiter of the organization opens a recording
- **THEN** they get a link that stops working after 5 minutes

#### Scenario: Everyone else
- **WHEN** a recruiter of another organization, a candidate or a platform admin requests a recording link
- **THEN** no link is given

#### Scenario: File address without a link
- **WHEN** a file is requested from storage without a valid link
- **THEN** storage refuses it

### Requirement: Opening a recording is logged
The system SHALL store who opened which recording and when, before it gives the link.

#### Scenario: Log entry
- **WHEN** a recruiter gets a recording link
- **THEN** the audit log has an entry with the recruiter, the interview and the time

### Requirement: Recordings are deleted after 90 days
A recording SHALL NOT be openable once 90 days have passed since it started, and its files SHALL be deleted automatically without a person or a running server.

#### Scenario: Day 91
- **WHEN** a recruiter requests a recording that started 91 days ago
- **THEN** no link is given, the page says that the recording was deleted, and scores are still shown

### Requirement: Video never affects the score
The system SHALL NOT send the recording or any image to an AI service, and scoring SHALL NOT use it.

#### Scenario: Scoring an interview
- **WHEN** an interview is scored
- **THEN** only the written transcript and the question plan are used
