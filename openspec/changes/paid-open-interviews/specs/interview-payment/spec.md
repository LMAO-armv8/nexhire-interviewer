# Spec Delta

## Purpose

Decides when an open interview counts as paid.

## ADDED Requirements

### Requirement: Only a verified payment opens the interview
The system SHALL open an interview only after it has verified with Razorpay's signature, webhook or server that the full price was paid for its order. The price SHALL be 299 rupees and SHALL come from the server.

#### Scenario: Browser claims a payment
- **WHEN** a request says that a payment was made but its signature is wrong
- **THEN** the interview stays closed

#### Scenario: Browser closed after paying
- **WHEN** the candidate pays and closes the page before it answers
- **THEN** the webhook opens the interview

#### Scenario: Other amount
- **WHEN** a payment has another amount, currency or order
- **THEN** the interview stays closed and the case is logged

### Requirement: The webhook accepts only Razorpay
The webhook SHALL refuse every request without a valid signature over its raw body, and SHALL ignore events that it has already handled.

#### Scenario: Forged webhook
- **WHEN** a request to the webhook has a missing or wrong signature
- **THEN** it is refused and nothing changes

#### Scenario: Repeated or late events
- **WHEN** the same event arrives twice, or events arrive in another order
- **THEN** the result is the same as with one delivery in order

### Requirement: A payment is worth one completed interview
A paid interview SHALL stay usable until it is completed. The candidate SHALL NOT be asked to pay twice for it.

#### Scenario: Interviewer fails
- **WHEN** the call breaks before the interview is completed
- **THEN** the candidate can go on or start again without paying

#### Scenario: Two tabs
- **WHEN** the candidate opens the payment in two tabs
- **THEN** both use the same order

### Requirement: Refunds are followed
When Razorpay reports a full refund, the system SHALL close an interview that has not started and SHALL note the refund otherwise.

#### Scenario: Refund before the start
- **WHEN** the owner refunds an interview that has not started
- **THEN** it can no longer be started

### Requirement: No payment details here
The system SHALL store only the ids, amount and state of a payment, never card, bank or UPI details.

#### Scenario: Stored event
- **WHEN** a webhook contains details of the payment method
- **THEN** they are neither stored nor logged
