# Spec Delta

## Purpose

Lets recruiters see and sort all candidates of their organizations in one place.

## ADDED Requirements

### Requirement: Candidates of all jobs
A recruiter SHALL see the applications to all jobs of their organizations in one list, with search by name or email, filters by job, stage and interview, sorting and pages. Applications to other organizations SHALL NOT be listed or counted.

#### Scenario: Two organizations
- **WHEN** organizations A and B have candidates and a recruiter of A opens the list
- **THEN** only the candidates of A are listed and counted

#### Scenario: Withdrawn application
- **WHEN** a candidate withdraws an application
- **THEN** it is not listed or counted

### Requirement: Pipeline
Each application SHALL be in exactly one stage. A status set by a recruiter decides first: shortlisted, hired or rejected. A new application is in "AI interview" while the interview runs, in "Under review" when it is completed, and otherwise in "Applied".

#### Scenario: Interview is completed
- **WHEN** the interview of a new application is completed
- **THEN** the application moves to "Under review", and no score moves it further

### Requirement: AI and people are kept apart
The page of a candidate SHALL show the points of the AI and the decision of the recruiter in separate places and say which is which. Strong and weak skills SHALL be worked out from the points for each skill. The page SHALL NOT show a score or text that the AI has not given.

#### Scenario: Scored interview
- **WHEN** a recruiter opens a scored candidate
- **THEN** the score, the points for each skill and the reasons are marked as given by an AI, and the decision is marked as made by people

### Requirement: Numbers come from stored data
The overview SHALL count stored records only. Where there is none, it SHALL say so.

#### Scenario: New organization
- **WHEN** an organization has no jobs yet
- **THEN** the overview explains the first steps and shows no chart
