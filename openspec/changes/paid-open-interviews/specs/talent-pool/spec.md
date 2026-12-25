# Spec Delta

## Purpose

Shows finished open interviews to all recruiters, with the agreement of the candidate.

## ADDED Requirements

### Requirement: All recruiters see finished open interviews
Every active recruiter of an active organization SHALL see completed and scored open interviews with name, contact details, resume, score, reasons and recording. Unpaid or unfinished ones SHALL NOT be visible to them.

#### Scenario: Recruiters of two organizations
- **WHEN** an open interview is scored
- **THEN** recruiters of both organizations find it in "Talent"

#### Scenario: Job applicants stay private
- **WHEN** a candidate has an open interview and also applied to one organization
- **THEN** other organizations see only the open interview and nothing about the application

#### Scenario: Files are opened
- **WHEN** a recruiter opens the resume or the recording
- **THEN** the audit log holds who and when, before a link is given

### Requirement: Agreement comes first
The candidate SHALL agree to a consent text that says that recruiters of all organizations can see the interview. Consent to a job interview SHALL NOT count for this.

#### Scenario: Only job consent
- **WHEN** a candidate has only agreed to a job interview
- **THEN** no recruiter of another organization sees anything of it

### Requirement: Each organization has its own status
Recruiters SHALL be able to set New, Shortlisted, Rejected or Hired for their organization. Other organizations SHALL NOT see it. Shortlisted and Hired SHALL offer the status email. Rejected SHALL NOT send one.

#### Scenario: Two decisions
- **WHEN** one organization sets Shortlisted and another sets Rejected
- **THEN** each sees only its own status, and the candidate can only get the shortlisting email

### Requirement: The candidate can leave
Withdrawing SHALL hide the entry from all recruiters at once and SHALL delete resume, recording, answers and scores. The payment record SHALL stay.

#### Scenario: Withdrawal
- **WHEN** the candidate withdraws an open interview
- **THEN** no recruiter can open it any more, and its files are deleted
