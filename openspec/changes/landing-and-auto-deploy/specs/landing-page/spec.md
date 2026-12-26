# Spec Delta

## Purpose

Lets someone without access to the rest of the product build and preview the public website.

## ADDED Requirements

### Requirement: The landing page stands alone
The folder `apps/landing` SHALL build with its own commands, without keys and without other folders of this repository.

#### Scenario: The folder is sent to a builder
- **WHEN** a builder copies only this folder, and runs `npm install` and `npm run check`
- **THEN** the page builds and its checks pass

### Requirement: The landing page replaces the old website
The landing page SHALL be published at `nexhire.space`. The old website SHALL stay unchanged at its host, so that it can come back.

#### Scenario: A visitor opens the domain
- **WHEN** a visitor opens `nexhire.space`
- **THEN** the landing page is shown and not the old website

#### Scenario: The owner wants the old website back
- **WHEN** the route of the landing page is removed
- **THEN** `nexhire.space` shows the old website again
