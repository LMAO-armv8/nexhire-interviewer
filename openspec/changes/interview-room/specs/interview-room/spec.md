# Spec Delta

## Purpose

Makes the interview feel like a video meeting with a person who introduces itself, listens and says goodbye.

## ADDED Requirements

### Requirement: The call has a page of its own
The call SHALL open on its own page that shows the interviewer and the candidate side by side, and shows whether the interviewer speaks, listens or thinks.

#### Scenario: Start
- **WHEN** the candidate starts the interview
- **THEN** both sides fill the page, and nothing else of the app is around them

#### Scenario: Opened too early
- **WHEN** the page is opened before consent or payment, or after the end
- **THEN** the candidate comes to the page of the interview

### Requirement: Questions can be read
The interviewer's words SHALL appear as large text while they are spoken, and SHALL stay until the interviewer speaks again.

#### Scenario: While answering
- **WHEN** the candidate answers a question
- **THEN** the question can still be read, and the candidate's own words appear below it

### Requirement: Both introduce themselves first
The interviewer SHALL say that it is an AI, what the interview is about and how many questions there are, and SHALL ask the candidate for a short introduction before the first question. The introduction SHALL NOT be scored.

#### Scenario: Introduction
- **WHEN** the candidate has introduced themselves
- **THEN** the interviewer thanks them and asks the first question

#### Scenario: Return after the introduction
- **WHEN** the call breaks after the first question and the candidate returns
- **THEN** the open question is asked again, without another introduction

### Requirement: The candidate can ask back
The interviewer SHALL answer when the candidate asks to repeat a part, to say it in simpler words, for time, or how the interview works. It SHALL NOT help with the answer. Such a remark SHALL NOT count as the answer.

#### Scenario: Question again
- **WHEN** the candidate asks to repeat the question, also with a number that differs from the interviewer's count
- **THEN** the interviewer says the open question again word for word, and nothing is stored as an answer

#### Scenario: Pause for thought
- **WHEN** the candidate pauses for up to 3 seconds in the middle of an answer
- **THEN** the interviewer keeps listening

#### Scenario: Longer pause
- **WHEN** the candidate goes on with the answer before the next question was asked in full
- **THEN** the interviewer goes back to the open question, and both parts count as one answer

#### Scenario: Second part again
- **WHEN** the candidate asks to repeat the second part of the question
- **THEN** the interviewer says that part again and waits

#### Scenario: Asking for help
- **WHEN** the candidate asks for a hint
- **THEN** the interviewer kindly says that it cannot help with answers

### Requirement: A short problem does not end the interview
The interviewer SHALL wait when an outside service is busy for some seconds. When an interviewer leaves, the page SHALL call another one by itself, at most 3 times in a row, and keep the answers.

#### Scenario: Limit per minute
- **WHEN** the model refuses some requests in a row
- **THEN** the interview goes on after a pause

#### Scenario: Interviewer leaves
- **WHEN** the interviewer leaves because of a fault
- **THEN** another one comes without a click and asks the open question again

### Requirement: A clear end
After the last answer the interviewer SHALL say goodbye in full. The page SHALL then say that the interview is over, save the recording and thank the candidate, without an error or a click.

#### Scenario: Last answer
- **WHEN** the last answer is given
- **THEN** the candidate hears the goodbye and sees that the interview is over
