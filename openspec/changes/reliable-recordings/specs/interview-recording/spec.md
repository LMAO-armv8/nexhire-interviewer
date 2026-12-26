# Spec Delta

## Purpose

Makes sure that a recruiter can play the whole interview, or is told what is missing.

## MODIFIED Requirements

### Requirement: Uploads are limited
An upload link SHALL work only for one part of the candidate's own interview, for at most 10 minutes, and for at most 5 MB. A segment SHALL have at most 720 parts and an interview at most 10 segments. Missing parts SHALL be taken for 2 days after the interview.

#### Scenario: Too many parts
- **WHEN** a candidate asks for a link beyond the last allowed part
- **THEN** the request fails with status 400

#### Scenario: Too late
- **WHEN** a candidate asks for a link for a confirmed segment, more than 2 days after the interview, or after a withdrawal
- **THEN** the request fails with status 409

## ADDED Requirements

### Requirement: A recording is complete only when the server has checked it
The server SHALL compare the size of every part in storage with what the browser recorded, and SHALL check size, type, structure and length of the joined file. It SHALL NOT rely on the browser saying that it has sent everything. The structure and length of MP4 files are not checked.

#### Scenario: Parts are missing or damaged
- **WHEN** the browser ends a segment and parts are missing or have another size
- **THEN** the server names them, keeps all others, and the browser sends them again

#### Scenario: File is too short
- **WHEN** all parts arrived but the file is damaged or shorter than the recording
- **THEN** the recording is shown as incomplete and the server log says so

### Requirement: The upload can take longer than the interview
The interview SHALL end and be scored without waiting for the recording. The candidate's page SHALL show the progress and SHALL thank the candidate only when the server has confirmed the recording or refused it for good.

#### Scenario: Slow connection
- **WHEN** parts are still waiting when the interview ends
- **THEN** they are all sent, however long it takes, and the recording is complete

### Requirement: Unsent video survives a closed page
The browser SHALL keep a copy of each part until the server has confirmed the segment, and SHALL send the rest when the candidate opens the dashboard or the interview again within 2 days. The copy SHALL be deleted after that.

#### Scenario: Page closed while saving
- **WHEN** the candidate closes the page before everything is sent and opens the dashboard later in the same browser
- **THEN** the rest is sent and the recording is complete

#### Scenario: Still recording in another tab
- **WHEN** the dashboard is opened while another tab records
- **THEN** that recording is not touched

### Requirement: Opening a recording never ends it
A recruiter SHALL be able to play what has arrived, and later parts SHALL still be taken.

#### Scenario: Opened during a pause
- **WHEN** a recruiter opens the recording while the candidate has no connection
- **THEN** the candidate's next part is accepted, and the next opening includes it

### Requirement: Recruiters see the state of a recording
The page SHALL say whether a recording is available, is still being sent, has a missing part, failed or was deleted, before it is opened. It SHALL NOT show a player when there is nothing to play.

#### Scenario: Nothing arrived
- **WHEN** no video arrived within an hour after the interview
- **THEN** the page says that the recording could not be saved and that the scores are not affected
