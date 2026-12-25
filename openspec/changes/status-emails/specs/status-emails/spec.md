# Spec Delta

## Purpose

Tells a candidate by email when a recruiter decides about the application, without an email that nobody meant to send.

## ADDED Requirements

### Requirement: A status change can inform the candidate
When a recruiter sets New, Shortlisted, Rejected or Hired and confirms the email, the system SHALL send the text of that status to the candidate. The same holds for each organization that decides about an interview without a job. No email SHALL be sent because of a score.

#### Scenario: Shortlisted
- **WHEN** a recruiter sets Shortlisted and confirms
- **THEN** the candidate gets the shortlisting email with the job and the organization, and an answer goes to that recruiter

#### Scenario: Back to an earlier status
- **WHEN** a recruiter rejects a shortlisted candidate and then sets Shortlisted again, each time with an email
- **THEN** the candidate gets three emails

#### Scenario: Without an email
- **WHEN** the recruiter chooses to change the status without an email
- **THEN** the status changes and nothing is sent

### Requirement: The candidate sees the status
The dashboard of the candidate SHALL show the status of an application from the moment a recruiter sets it, also when no email was sent. It SHALL NOT show a score or a rank. The recruiter SHALL be told this before the change.

#### Scenario: Rejected without an email
- **WHEN** a recruiter rejects a candidate without an email and the candidate opens the dashboard
- **THEN** it says that the hiring team has decided not to go on, and offers no interview

#### Scenario: Back to New
- **WHEN** the recruiter sets New again
- **THEN** the dashboard shows the state of the application or interview as before

### Requirement: The candidate hears of an assigned interview
When a recruiter approves an interview, the system SHALL send the candidate one email with a link. The interview SHALL be open also when the email fails, and the page SHALL then offer to send it.

#### Scenario: Approval
- **WHEN** a recruiter approves an interview
- **THEN** the candidate gets one email with the job, the organization and a link to the interview

### Requirement: The recruiter sees the email first
The page SHALL show the exact text and the recipient before an email about a status is sent.

#### Scenario: Dialog closed
- **WHEN** the recruiter closes the dialog
- **THEN** neither the status nor anything else changes

### Requirement: Failures are visible
The status SHALL be kept when sending fails, and the page SHALL say so and offer to send again. The same email SHALL NOT be sent twice by a repeated request.

#### Scenario: Mail service refuses
- **WHEN** the mail service does not accept the email
- **THEN** the status is stored, the page says that no email was sent, and "Send again" sends it

#### Scenario: Double click
- **WHEN** the same request arrives twice
- **THEN** the candidate gets one email

### Requirement: Emails reveal no more than the decision
The email SHALL NOT contain a score, a rank or remarks of the AI. Only recruiters of the organization SHALL be able to cause it.

#### Scenario: Recruiter of another organization
- **WHEN** a recruiter of another organization asks to send the email
- **THEN** the request is refused as if the application did not exist
