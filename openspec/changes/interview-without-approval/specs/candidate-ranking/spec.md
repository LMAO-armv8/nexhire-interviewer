# Spec Delta

## Purpose

Shows recruiters at a glance where each applicant stands.

## ADDED Requirements

### Requirement: Interview, evaluation and decision are shown apart
The list of applicants SHALL show for each applicant the state of the interview (not started, in progress, partially completed, completed, consent withdrawn), the state of the evaluation (pending, completed, no answers) and the application status set by a recruiter. Only a finished and scored interview SHALL have a rank.

#### Scenario: Applied a moment ago
- **WHEN** a candidate has applied and not started
- **THEN** the recruiter sees the applicant with interview "Not started", evaluation "Pending" and status "New"

#### Scenario: Cut off
- **WHEN** an interview ended before its last question and was scored
- **THEN** it is shown as partially completed, with a partial score and without a rank
