# Design

## Decisions

**1. The database function that stores the application also creates the interview.** Both are one transaction, so there is never one without the other. The unique keys on job and candidate, and on the application, prevent a second one, also when a request arrives twice.

**2. No separate access token.** The address holds the id of the interview, a random UUID with 122 random bits. Knowing it is not enough: every request also needs the session of the candidate who owns the interview. A link that works without signing in would be weaker, because it could be passed on.

**3. The resume is checked before the interview exists.** The API reads size and content of the file and copies it before it calls the function. A file that is refused leaves neither application nor interview.

**4. The test of a job locks with the first application.** The rule is the same as before, that everybody gets the same questions. Only the moment is earlier, because the interview now starts to exist with the application.

**5. `approve_interview` stays in the database, unused.** Migrations run before the new API is live, and the API before calls it in between. The same function without its caller does no harm and can go with a later change.

**6. Waiting applicants get an interview in the migration,** also rejected ones. The dashboard does not offer it while the status is Rejected, but it is there when a recruiter sets another status. They get no email.

## Risks

- [Anybody with the link can cause the cost of one interview per job] -> An account needs a confirmed email address, registering is limited to 20 an hour for one address of the internet, and applying to 300. Closing the job stops new applications. The free plan of Groq allows about 3 interviews a day, so it has to be the paid plan before a link goes to many people.
- [Nobody reads the resume before the interview] -> An unreadable resume is noted for the recruiter, as before.
- [The candidate closes the page and does not find the way back] -> The job page and the dashboard both link to the interview.
- [Applicants agreed to an earlier notice that recruiters invite them] -> The notice is changed for new applicants. The interview itself still begins only after the consent. A lawyer has to review the notice, as before.
