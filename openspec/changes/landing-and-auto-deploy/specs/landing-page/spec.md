# Spec Delta

## Purpose

Lets someone without access to the rest of the product build and preview the public website.

## ADDED Requirements

### Requirement: The landing page stands alone
The folder `apps/landing` SHALL build with its own commands, without keys and without other folders of this repository.

#### Scenario: The folder is sent to a builder
- **WHEN** a builder copies only this folder, and runs `npm install` and `npm run check`
- **THEN** the page builds and its checks pass

### Requirement: The old website stays until the owner decides
The landing page SHALL be published at `landing.nexhire.space` and SHALL NOT be indexed there by search engines. It SHALL replace `nexhire.space` only after the owner approves it.

#### Scenario: Preview
- **WHEN** the landing page is deployed before that approval
- **THEN** `nexhire.space` still shows the old website
