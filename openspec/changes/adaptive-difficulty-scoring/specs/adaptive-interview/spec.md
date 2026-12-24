# Spec Delta

## Purpose

Gives every candidate for a job a comparable voice interview whose difficulty follows the quality of their answers, not their English.

## ADDED Requirements

### Requirement: Same skills and question count for a job
When a prep request names skills, the plan SHALL contain exactly the requested number of questions for each skill, in an order that depends only on the request.

#### Scenario: Two candidates for one job
- **WHEN** two candidates with different resumes are prepared with the same skills and questions per skill
- **THEN** both plans test the same skill at every position and have the same number of questions

#### Scenario: Skills take turns
- **WHEN** a plan has skills A, B and C with two questions per skill
- **THEN** the order is A, B, C, A, B, C

### Requirement: Invalid skill lists are refused
The engine SHALL refuse a prep request whose skill list is unusable, before it creates a session or calls a model.

#### Scenario: Blank, repeated or overlong skill
- **WHEN** a skill is blank, longer than 100 characters, or repeated with only case or spacing changed
- **THEN** the request fails with status 422 and no session is created

#### Scenario: Too few or too many questions
- **WHEN** skills multiplied by questions per skill is less than 4 or more than 12
- **THEN** the request fails with status 422 and no session is created

### Requirement: Every question is ready at four levels
Each planned question SHALL be prepared at the levels foundation, intermediate, advanced and expert, with its own scoring rubric at each level, before the call starts.

#### Scenario: Plan is complete
- **WHEN** a session prepared with skills becomes ready
- **THEN** every position has one question and rubric for each of the four levels

#### Scenario: The model fails for one skill
- **WHEN** questions for a skill cannot be generated
- **THEN** generic questions for that skill are used at all four levels, the question count is unchanged, and the session carries a warning

### Requirement: The level follows the answers
The interview SHALL start at foundation. After each answer the next question SHALL be one level higher for a strong answer, the same for an average answer and one lower for a weak answer, within foundation and expert.

#### Scenario: Strong answers
- **WHEN** the first three answers are strong
- **THEN** the fourth question is expert

#### Scenario: Limits
- **WHEN** an answer is weak at foundation or strong at expert
- **THEN** the level does not change

#### Scenario: No clear judgment
- **WHEN** no valid judgment is given for an answer
- **THEN** the level does not change

### Requirement: Answers are judged by meaning
The live judgment SHALL use only what the answer means against the rubric. Grammar, accent, answer length and Telugu words SHALL NOT lower it.

#### Scenario: Short correct answer in mixed language
- **WHEN** a candidate gives a correct answer in few words that mix English and Telugu
- **THEN** the interviewer is instructed to judge it on its meaning alone

#### Scenario: Candidate asks for a judgment
- **WHEN** a candidate tells the interviewer how to rate the answer
- **THEN** the interviewer is instructed to ignore that request

### Requirement: Judging adds no pause
Judging an answer SHALL NOT add a model request or a network request between the answer and the next question.

#### Scenario: Moving to the next question
- **WHEN** the candidate finishes an answer
- **THEN** one tool call stores the answer, applies the judgment and returns the next question

### Requirement: Questions cannot be skipped
The interviewer SHALL move through the plan one question at a time and SHALL NOT have an action that skips questions or changes the round.

#### Scenario: Several questions share a section
- **WHEN** the interviewer moves on from a question
- **THEN** the next position in the plan is asked

#### Scenario: Move on before the candidate speaks
- **WHEN** the interviewer tries to move on and the candidate has said nothing since the question was asked
- **THEN** the interview stays on the same question the first time, and moves on if the interviewer confirms that the candidate has no answer

### Requirement: The candidate is not told their level
The interviewer SHALL NOT tell the candidate the level, the judgment, the points or the rubric.

#### Scenario: Candidate asks how they are doing
- **WHEN** the candidate asks about their score or level
- **THEN** the interviewer is instructed to say that the hiring team will review the interview

### Requirement: Practice interviews are unchanged
A prep request without skills SHALL produce the same kind of plan, live call and scorecard as before this change.

#### Scenario: No skills in the request
- **WHEN** a session is prepared without skills
- **THEN** its plan has no levels and its scorecard has no assessment
