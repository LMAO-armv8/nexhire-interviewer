# Spec Delta

## Purpose

Shows platform admins the interviews of all organizations, without opening more to anyone else.

## ADDED Requirements

### Requirement: Platform admins see all interviews
An active platform admin SHALL see the interviews of every organization and those without a job, in every status, with candidate name, email, interview id, organization, job title, type, status, score, creation date and completion date. Applicants without an interview and candidates who only registered SHALL be listed apart from the interviews.

#### Scenario: Several organizations
- **WHEN** organizations A, B and C have interviews that are pending, in progress and completed
- **THEN** a platform admin sees all of them, each with the name of its organization

#### Scenario: Withdrawn application
- **WHEN** a candidate withdrew an application or its job was deleted
- **THEN** it is not listed

### Requirement: Nobody else sees the overview
Recruiters, organization admins, candidates, disabled platform admins and visitors SHALL NOT get anything from it. The API and the database SHALL each refuse on their own. What recruiters see SHALL NOT change.

#### Scenario: Organization admin
- **WHEN** a recruiter or an organization admin of organization A asks for the overview or for a result of organization B
- **THEN** the API answers with status 403

#### Scenario: Direct call
- **WHEN** a signed-in user calls the database functions directly
- **THEN** the database refuses

### Requirement: Only the needed data
The overview SHALL be read-only. It SHALL NOT contain phone numbers, resumes, recordings, transcripts or the reasons of the AI.

#### Scenario: Result of an interview
- **WHEN** a platform admin opens the result of a scored interview
- **THEN** the score, the level and the points for each question are shown, without the reasons

### Requirement: Search, filters and counts
The overview SHALL filter by organization, status, type, job title and creation date, and search by name, email and the start of the interview id. It SHALL show how many interviews match each view and the numbers of each organization.

#### Scenario: Filter and view
- **WHEN** a platform admin filters by organization A
- **THEN** the counts of all views are those of organization A

#### Scenario: From the dashboard
- **WHEN** a platform admin clicks organization A in the list of organizations
- **THEN** the overview opens with the interviews of organization A only

### Requirement: Access is logged
Each look at the list and each opened result SHALL be in the audit log with person, time and address before data is returned.

#### Scenario: Result is opened
- **WHEN** a platform admin opens a result
- **THEN** the audit log holds the admin, the candidate, the interview and its organization
