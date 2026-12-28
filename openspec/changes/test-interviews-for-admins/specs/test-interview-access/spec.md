# Spec Delta

## Purpose

Decides who sees interviews without a job.

## ADDED Requirements

### Requirement: Only platform admins see interviews without a job
Recruiters SHALL NOT see an interview without a job, its candidate, its result, its recording or its resume, through any page, the API or the tables. Platform admins SHALL see it in their list of all interviews.

#### Scenario: A scored interview without a job
- **WHEN** an interview without a job is scored
- **THEN** platform admins find it with its score, and recruiters of every organization get nothing

#### Scenario: The same person applied to a job
- **WHEN** a candidate has an interview without a job and also applied to one organization
- **THEN** recruiters of that organization see only the application and its interview

### Requirement: The candidate is told who sees it
The consent text and the payment page SHALL say that administrators of the platform see the interview and that recruiters do not.

#### Scenario: Before paying
- **WHEN** a candidate starts an interview without a job
- **THEN** the consent text and the payment page say so before any payment
