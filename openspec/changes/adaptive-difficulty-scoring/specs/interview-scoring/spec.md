# Spec Delta

## Purpose

Turns the answers of a leveled interview into a score that is comparable between candidates for one job, with reasons a recruiter can check.

## ADDED Requirements

### Requirement: Harder questions earn more points
Each answer SHALL be scored from 0 to 5 against its rubric after the call. Points SHALL be that score divided by 5, multiplied by the level value: basic 1, intermediate 2, advanced 3, expert 4.

#### Scenario: Same quality at two levels
- **WHEN** one answer scores 4 at basic and another scores 4 at advanced
- **THEN** they earn 0.8 and 2.4 points

### Requirement: Score is comparable within a job
The assessment SHALL report a score from 0 to 100: points earned divided by the most points possible for that number of questions when starting at basic.

#### Scenario: Perfect interview
- **WHEN** a candidate answers all six questions with a score of 5 and moves up after each answer
- **THEN** the points are 18 of 18 and the score is 100

#### Scenario: One strong answer and then nothing
- **WHEN** a candidate scores 5 on the first of six questions and leaves
- **THEN** the score is 1 of 18 points, not 100

### Requirement: Level reached
The assessment SHALL report the highest level at which the candidate had an answer scored 3 or more, or no level if there is none.

#### Scenario: Reached but not answered well
- **WHEN** a candidate scores 4 at intermediate and 1 at advanced
- **THEN** the level reached is intermediate

### Requirement: Unfinished interviews are marked
The assessment SHALL say whether the interview passed its last planned question, so that an unfinished interview is not read as a low result.

#### Scenario: Candidate hangs up
- **WHEN** the call ends before the last question is completed
- **THEN** the assessment is marked unfinished

#### Scenario: Candidate has no answer to a question
- **WHEN** a candidate passes one question without answering and completes the rest
- **THEN** that question earns 0 points and the assessment is marked finished

### Requirement: Reasons for every question
The assessment SHALL list each question asked with its skill, level, score, points and the evidence for the score.

#### Scenario: Recruiter checks a result
- **WHEN** an interview has been scored
- **THEN** the points of the listed questions add up to the total

### Requirement: Failed scoring is not a zero
If any answered question cannot be scored, the session SHALL be marked as an error that can be scored again, and no scorecard SHALL be stored.

#### Scenario: Model error on one question
- **WHEN** scoring fails for one of six answered questions
- **THEN** no scorecard is stored, and a later scoring request can succeed

### Requirement: Language does not change the score
The assessment SHALL NOT use fluency, grammar, accent or answer length.

#### Scenario: Low fluency
- **WHEN** two interviews have equal answer scores and different fluency
- **THEN** their assessments are equal

### Requirement: The score comes soon
Scoring SHALL start when the interview ends, and SHALL ask the model only once for each answer. It SHALL NOT wait for a summary, a language report or model answers.

#### Scenario: Six answers
- **WHEN** an interview with six answers is scored
- **THEN** the model gets six requests, and the score is stored after the last one

### Requirement: The assessment never decides
The assessment SHALL NOT contain a pass, fail, reject or hire decision.

#### Scenario: Very low score
- **WHEN** a candidate scores 0
- **THEN** the assessment reports the score and reasons only

### Requirement: Who may start and write an assessment
Only a caller with the internal secret SHALL be able to prepare a leveled interview, store its answers or start its scoring, when that secret is configured.

#### Scenario: Missing secret
- **WHEN** a caller without the secret sends a prep, live result or score request
- **THEN** the request fails with status 401 and nothing changes
