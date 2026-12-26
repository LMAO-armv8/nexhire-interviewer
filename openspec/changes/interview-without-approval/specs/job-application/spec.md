# Spec Delta

## Purpose

Lets a candidate go from the application straight to the interview.

## REMOVED Requirements

### Requirement: A recruiter approves each interview

**Reason**: The owner decided that candidates do not wait for a recruiter.
**Migration**: Applicants without an interview get one when this goes live.

## ADDED Requirements

### Requirement: An application opens the interview
A stored application SHALL have exactly one interview from the same moment on. The candidate SHALL be taken to it without any action by a recruiter. Only this candidate SHALL be able to open or start it.

#### Scenario: Successful application
- **WHEN** a candidate sends a valid application
- **THEN** the page of the interview opens, which begins with the consent

#### Scenario: Refused resume
- **WHEN** the resume is refused
- **THEN** neither an application nor an interview exists

#### Scenario: Request arrives several times
- **WHEN** a candidate sends the application for one job several times at once
- **THEN** one application with one interview exists, and the other requests are refused

#### Scenario: Another candidate has the address
- **WHEN** another candidate opens the address of the interview
- **THEN** the answer is the same as for an interview that does not exist

### Requirement: The candidate finds the way back
The job page and the dashboard SHALL link to an interview that is not finished, as long as the application is not withdrawn or rejected.

#### Scenario: Page closed before the interview
- **WHEN** a candidate applies, closes the page and opens the job link or the dashboard later
- **THEN** a link leads to the interview

### Requirement: Applicants who waited are not forgotten
Applications without an interview SHALL get one when this change goes live, unless they were withdrawn. Existing interviews SHALL NOT change.

#### Scenario: Applied before the change
- **WHEN** a candidate applied and no recruiter had approved the interview
- **THEN** the dashboard offers the interview
