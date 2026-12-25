# Spec Delta

## Purpose

Lets a candidate take the AI interview without a job.

## ADDED Requirements

### Requirement: An interview without a job
A signed-in candidate SHALL be able to start an open interview with a resume in PDF or DOCX format of at most 5 MB. A candidate SHALL have at most one unfinished open interview.

#### Scenario: Start
- **WHEN** a candidate uploads a valid resume
- **THEN** the consent text for open interviews is shown, and after agreement the payment

#### Scenario: Second start
- **WHEN** a candidate with an unfinished open interview starts another one
- **THEN** they are taken to the unfinished one

### Requirement: The candidate knows what it is
Before the payment the page SHALL say the price, that this is a test interview and no promise of a job, that recruiters of all organizations will see the result, and the refund rule.

#### Scenario: Before paying
- **WHEN** the payment page is shown
- **THEN** all four points are on it and no resume has been sent to the engine

### Requirement: Questions come from the resume
The system SHALL test 3 skills found in the resume with 2 questions each, using the same levels and points as job interviews. Fewer skills in the resume SHALL lead to more questions for each, 4 at least in total.

#### Scenario: Normal resume
- **WHEN** a paid interview is prepared from a resume with many skills
- **THEN** the candidate sees the 3 chosen skills before the call

#### Scenario: Unreadable resume
- **WHEN** no skill can be found
- **THEN** the candidate can upload another resume without paying again
