# Spec Delta

## Purpose

Lets recruiters describe a job once, share it by link, and test every candidate for it on the same skills.

## ADDED Requirements

### Requirement: Recruiters create jobs for their organization
A recruiter of an active organization SHALL be able to create a job with a title, a description, a list of skills and the number of questions per skill. A new job SHALL be open.

#### Scenario: Valid job
- **WHEN** a recruiter submits a title, a description, three skills and two questions per skill
- **THEN** the job is open and its link can be copied

#### Scenario: Unusable skill list
- **WHEN** a skill is blank, longer than 100 characters or repeated with only case or spacing changed, or skills multiplied by questions per skill is less than 4 or more than 12
- **THEN** the job is not saved and the form names the problem

### Requirement: Only the organization manages its jobs
Only recruiters of the job's organization SHALL be able to list, change, close or delete it. Candidates, other organizations and platform admins SHALL NOT.

#### Scenario: Recruiter of another organization
- **WHEN** a recruiter requests or changes a job of another organization
- **THEN** the answer is the same as for a job that does not exist

#### Scenario: Suspended organization
- **WHEN** the organization is suspended
- **THEN** its recruiters cannot see or change its jobs, and its job links stop working

### Requirement: A job is public only through its link
Anyone with the link SHALL see the title, the description and the organization name of an open job. No page or answer SHALL list jobs to the public or show the skills to be tested.

#### Scenario: Visitor without an account
- **WHEN** a visitor opens the link of an open job
- **THEN** the page shows the job and offers to sign in or register to apply

#### Scenario: Closed, deleted or unknown job
- **WHEN** a visitor opens the link of a job that is closed, deleted or never existed
- **THEN** the page says that the job is not open, without saying which of these it is

### Requirement: The test stays the same for everyone
Once an interview is approved for a job, its description, skills and questions per skill SHALL NOT change.

#### Scenario: Change before the first approval
- **WHEN** a recruiter changes the skills and no interview has been approved
- **THEN** the change is saved

#### Scenario: Change after the first approval
- **WHEN** a recruiter tries to change the skills after an interview has been approved
- **THEN** the change is refused with a reason, and the title can still be changed

### Requirement: Closing stops new applications only
Closing a job SHALL stop new applications. Existing applications and approved interviews SHALL continue. A closed job can be opened again.

#### Scenario: Interview after closing
- **WHEN** a job is closed after a candidate's interview was approved
- **THEN** the candidate can still take the interview

### Requirement: Deleting a job deletes its data
Deleting a closed job SHALL hide it from everyone at once, and SHALL delete its applications, resumes, interviews, recordings and scores. The recruiter SHALL confirm this first. The deletion SHALL be in the audit log.

#### Scenario: Job is still open
- **WHEN** a recruiter tries to delete an open job
- **THEN** the request is refused and nothing is deleted

#### Scenario: Storage is down
- **WHEN** a job is deleted and its files cannot be deleted
- **THEN** the job stays hidden, and deletion is tried again the next time a recruiter of the organization opens the job list
