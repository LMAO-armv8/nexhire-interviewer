# Spec Delta

## Purpose

Defines how the product is reachable on the internet, who can reach its inner parts, where its secrets are kept, and what it costs while idle.

## ADDED Requirements

### Requirement: Only the web address is meant for people
The web app and the API SHALL share one HTTPS address. The API SHALL NOT have an address of its own.

#### Scenario: Visitor opens the product
- **WHEN** a visitor opens the address over HTTPS
- **THEN** the page loads, and its requests to the API go to the same address

#### Scenario: Looking for the API
- **WHEN** someone lists the services and their addresses
- **THEN** the API is only reachable through the web app

### Requirement: The engine refuses everyone without the internal secret
Every engine address that reads or changes interview data SHALL answer only requests with the internal secret. The browser SHALL NOT receive this secret or the engine's address.

#### Scenario: Stranger calls the engine
- **WHEN** a request without the secret, or with a wrong one, asks for a session, a preparation or a score
- **THEN** it is refused with status 401 or 403 and no data is returned

### Requirement: Each part gets only its own secrets
Secrets SHALL be stored in a secret store and given only to the part that needs them. They SHALL NOT be in git, in an image or in a log.

#### Scenario: Image is inspected
- **WHEN** the files, settings and build history of an image are searched for the keys
- **THEN** none is found

#### Scenario: Web app
- **WHEN** the settings of the web app's container are listed
- **THEN** they hold no key of Supabase, Groq, Soniox or LiveKit

#### Scenario: Accounts of the services
- **WHEN** the engine's service account tries to read recordings, resumes or the Supabase key
- **THEN** Google Cloud refuses it

### Requirement: Nothing runs while nobody uses it
All parts of ours SHALL stop when they are idle, and SHALL start again by themselves for the next visitor or call.

#### Scenario: Idle
- **WHEN** nobody has used the product for an hour
- **THEN** no container of the web app, API, engine or interviewer is running

#### Scenario: First call after a pause
- **WHEN** a candidate joins a call while no interviewer is running
- **THEN** the interviewer joins within 60 seconds

### Requirement: Spending has an upper limit
The number of containers of each service SHALL be limited, and the owner SHALL get an email when the monthly spending reaches a set amount.

#### Scenario: Flood of requests
- **WHEN** far more requests arrive than usual
- **THEN** no service starts more containers than its limit

### Requirement: A limit per visitor counts real visitors
The API SHALL count its limits per visitor address by the address that Google saw, or that our own forwarder saw and proved with its key, not by one that the visitor claims.

#### Scenario: Invented address
- **WHEN** a visitor sends a new invented X-Forwarded-For value with each request
- **THEN** the limit is reached as if the header had not been sent

#### Scenario: Invented forwarder
- **WHEN** a visitor names an address in the headers of the forwarder without its key
- **THEN** the named address is ignored

### Requirement: A failed deployment changes nothing for visitors
A new version SHALL receive visitors only after it has started and answered a check. The owner SHALL be able to go back to the version before with one command.

#### Scenario: New version does not start
- **WHEN** a new version stops while starting
- **THEN** visitors stay on the version before and the command reports the failure

#### Scenario: Going back
- **WHEN** the owner runs the command to go back
- **THEN** visitors get the version before, without a new build
