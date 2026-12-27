# Spec Delta

## Purpose

Lets an applicant pay for the AI interview or wait for a manual one.

## ADDED Requirements

### Requirement: The applicant chooses
After applying, the candidate SHALL be offered the AI interview with its price, and a manual interview by the hiring team without a payment. The page SHALL say that paying is not required and does not give a job.

#### Scenario: Wants to wait
- **WHEN** a candidate applies and does not pay
- **THEN** the application counts in full, and the dashboard says that the hiring team will contact them

#### Scenario: Changes their mind
- **WHEN** a candidate who waited wants the AI interview and is not rejected
- **THEN** they can still pay and take it

### Requirement: Only a paid AI interview starts
The interview of a new application SHALL give out no questions, call or recording until our server has confirmed the payment. One payment SHALL be for one interview.

#### Scenario: Skips the payment
- **WHEN** a candidate agrees to the interview and asks for the questions, the call or the recording without paying
- **THEN** each request is refused

#### Scenario: Paid
- **WHEN** the payment is confirmed
- **THEN** the interview can start at once

#### Scenario: Rejected before paying
- **WHEN** a recruiter has rejected an applicant who has not paid
- **THEN** the applicant cannot pay

#### Scenario: Rejected after paying
- **WHEN** a recruiter rejects an applicant who has paid and not finished
- **THEN** the applicant can still take the interview

### Requirement: Earlier applicants pay nothing
Interviews that existed before this change SHALL stay free.

#### Scenario: Applied before
- **WHEN** a candidate applied before this change and has not started
- **THEN** the interview starts without a payment

### Requirement: Recruiters see who waits for them
The list of applicants SHALL show an applicant without a paid AI interview as waiting for a manual interview.

#### Scenario: Not paid
- **WHEN** a recruiter opens such an applicant
- **THEN** the page says that the candidate waits for a manual interview, and shows the contact details and the resume
