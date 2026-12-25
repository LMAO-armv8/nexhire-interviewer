# Spec Delta

## Purpose

Brings each checked change to the live site without a laptop.

## ADDED Requirements

### Requirement: Only checked changes go live
A push to `main` SHALL be deployed only when all checks of its workflow pass. A pull request SHALL never be deployed.

#### Scenario: A test fails
- **WHEN** a check fails after a push to `main`
- **THEN** nothing is deployed

#### Scenario: Only the landing page changes
- **WHEN** a push changes only `apps/landing`
- **THEN** only the landing page is checked and deployed

### Requirement: GitHub stores no key
GitHub SHALL get a short login from Google, only for this repository, its owner and the branch `main`. Keys SHALL be read from Google Secret Manager during the deploy.

#### Scenario: Another branch
- **WHEN** a workflow on another branch asks Google for a login
- **THEN** Google refuses it
