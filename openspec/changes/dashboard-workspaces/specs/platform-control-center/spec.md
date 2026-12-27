# Spec Delta

## Purpose

Gives platform admins numbers and lists of the whole platform.

## ADDED Requirements

### Requirement: Numbers and lists of the platform
An active platform admin SHALL see totals, the interviews of each week, the growth of organizations, and lists of organizations, staff, candidates, jobs and the audit log, with search, filters and pages. All of it SHALL be read-only, except what platform admins could do before.

#### Scenario: Organization in the list
- **WHEN** a platform admin opens the organizations
- **THEN** each has its recruiters, jobs, candidates, interviews, status and creation date

### Requirement: Nobody else gets them
Recruiters, organization admins, candidates and visitors SHALL be refused by the API and by the database.

#### Scenario: Organization admin
- **WHEN** an organization admin asks for any of these addresses
- **THEN** the API answers with status 403

### Requirement: Personal data stays limited
These pages SHALL NOT contain phone numbers, resumes, answers or the reasons of the AI. Each look at the list of candidates SHALL be in the audit log, without the searched text.

#### Scenario: List of candidates
- **WHEN** a platform admin searches the candidates
- **THEN** the audit log holds the admin and the page, but not the search
