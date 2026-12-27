# Design

## Decisions

**1. The interview says whether it has to be paid.** `interviews.payment_required` is true for new applications and false for all interviews that exist. The function `is_paid`, which already guards the questions, the call and the recording, reads it. So there is one lock for both kinds of interview.

**2. The choice is not stored.** Not paid means waiting for a manual interview. A stored choice could disagree with the payment, and a candidate may change their mind.

**3. The same payment code for both kinds.** The addresses keep their names, so a page that was loaded before the deployment still works.

**4. Order of steps: apply, choose, consent, pay, interview.** As without a job, nobody pays before reading what happens in the interview.

**5. A rejected applicant can no longer pay.** Who has paid keeps the interview, also when a recruiter rejects the application meanwhile.

**6. A refund closes an AI interview that has not started.** The application stays, so the hiring team can still hold a manual interview.

**7. The payment page says that paying is not required and gives no job.** The status of an application is still set only by a recruiter.

## Risks

- [Paying candidates have a score and a rank, and the others come after them in the list] -> The list says who waits for a manual interview. The owner has to decide with a lawyer whether this is fair and allowed.
- [Fewer applicants take the AI interview] -> Nothing is lost: the application arrives as before.
- [The webhook is still refused on the live site] -> The signed answer of the payment window, and the question to Razorpay when the page is opened again, also open the interview.
