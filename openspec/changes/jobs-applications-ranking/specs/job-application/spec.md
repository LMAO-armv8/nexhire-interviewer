# Spec Delta

## Purpose

Lets a candidate apply for a job with a resume, and lets the hiring organization, and nobody else, read it and approve an interview.

## ADDED Requirements

### Requirement: Candidates apply with a resume
A signed-in candidate SHALL be able to apply once to an open job by uploading a resume in PDF or DOCX format of at most 5 MB.

#### Scenario: Successful application
- **WHEN** a candidate uploads a valid resume and submits
- **THEN** the application appears on the candidate's dashboard and in the recruiter's list for that job

#### Scenario: Wrong file
- **WHEN** the file is larger than 5 MB, empty, or its content is not PDF or DOCX whatever its name says
- **THEN** no application is created and the page says what is accepted

#### Scenario: Second application
- **WHEN** a candidate applies again to the same job
- **THEN** the request is refused and the first application is unchanged

#### Scenario: Job closes meanwhile
- **WHEN** the job is closed before the candidate submits
- **THEN** no application is created

### Requirement: Candidates come back to the job after signing in
A visitor who chooses to apply SHALL return to the same job page after signing in. The sign-in page SHALL NOT forward to any other address given in the link.

#### Scenario: Link with a foreign address
- **WHEN** a sign-in link carries anything other than a job identifier
- **THEN** it is ignored and the candidate reaches the dashboard

### Requirement: Candidates know what happens to the resume
Before the upload, the page SHALL say who can read the resume, which companies store it, and that it is kept until the job is deleted or the application is withdrawn.

#### Scenario: Reading the notice
- **WHEN** a candidate opens the application form
- **THEN** the notice names the hiring organization, Google Cloud and Supabase before a file can be sent

### Requirement: Access to applicants is limited to the organization
Recruiters SHALL see the name, email, phone, headline, location and resume only of candidates with an active application to their organization. Other candidates, other organizations and platform admins SHALL NOT see an application or its resume.

#### Scenario: Candidate applied elsewhere only
- **WHEN** a recruiter requests a candidate who applied only to another organization
- **THEN** no profile data is returned

#### Scenario: Recruiter is disabled
- **WHEN** a recruiter's account is disabled
- **THEN** the next request for an application or resume is refused

### Requirement: Resumes are private files
A resume SHALL open only through a link that works for 5 minutes and downloads the file. Each opening SHALL be in the audit log. If the log entry cannot be stored, no link is given.

#### Scenario: Recruiter opens a resume
- **WHEN** a recruiter of the organization opens a resume
- **THEN** the file downloads and the log holds who opened it and when

#### Scenario: Replacing a submitted resume
- **WHEN** the candidate's upload link is used again after the application was submitted
- **THEN** the submitted resume does not change

### Requirement: A recruiter approves each interview
An interview SHALL exist only after a recruiter of the organization approved it for that application. Each application SHALL have at most one interview. The approval SHALL be in the audit log.

#### Scenario: Approval
- **WHEN** a recruiter approves the interview
- **THEN** the candidate's dashboard links to the interview, which begins with the consent page

#### Scenario: Approved twice
- **WHEN** two recruiters approve the same application at the same moment
- **THEN** one interview exists and both see it as approved

#### Scenario: Not approved
- **WHEN** an application has not been approved
- **THEN** the candidate sees that the hiring team is reading the application, and has no interview

### Requirement: Candidates can withdraw an application
A candidate SHALL be able to withdraw an application at any time after confirming. This SHALL end the organization's access to the application, delete the resume and recording, and close the interview. It cannot be undone.

#### Scenario: Withdrawal
- **WHEN** a candidate withdraws an application
- **THEN** it is no longer in the recruiter's list, and its resume, score and recording cannot be opened

#### Scenario: Storage is down
- **WHEN** the files cannot be deleted at that moment
- **THEN** access has already ended, and deletion is tried again the next time the candidate opens the dashboard

### Requirement: Unfinished uploads do not stay
A resume that was uploaded but never submitted SHALL be deleted automatically within about two days.

#### Scenario: Candidate leaves the form
- **WHEN** a candidate uploads a file and closes the page
- **THEN** no recruiter can see the file and storage deletes it by age
