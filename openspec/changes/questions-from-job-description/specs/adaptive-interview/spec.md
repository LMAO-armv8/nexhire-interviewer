# Spec Delta

## Purpose

Makes the interview fit the job that the recruiter described.

## ADDED Requirements

### Requirement: Questions follow the job description
For an interview with a job, the questions on each skill SHALL be written with the job description as the recruiter entered it, up to 4,000 characters, the same for every candidate of the job. The description SHALL NOT change which skills are tested, the number and order of the questions, or the levels.

#### Scenario: Description names tasks
- **WHEN** a job tests SQL and its description says that the person fixes slow payment reports
- **THEN** the step that writes the questions gets this text and is told to build the SQL questions on such tasks

#### Scenario: Two candidates for one job
- **WHEN** two candidates with different resumes take the interview
- **THEN** both are tested on the same skills with the same number of questions, written from the same description

#### Scenario: Skill is not in the description
- **WHEN** the description says nothing about a skill of the job
- **THEN** the skill is still tested, with questions about its use in this role

#### Scenario: Interview without a job
- **WHEN** a candidate takes an interview without a job
- **THEN** the questions follow the resume as before
