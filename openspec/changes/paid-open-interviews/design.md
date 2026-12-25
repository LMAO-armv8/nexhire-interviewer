# Design

## Context

Today every interview belongs to an application, and every access rule follows from the organization of its job. Questions need skills that the job supplies. Candidates see no payment anywhere. See proposal.md for the motivation.

Facts from Razorpay's pages, read on 2026-12-25:

| Topic | Fact |
|---|---|
| Order | Created on the server, amount in paise: 29900 |
| After checkout | The browser gets a payment id and a signature: HMAC SHA256 of order id and payment id with the key secret |
| Webhook | Header `X-Razorpay-Signature` over the raw body with a secret of its own. Header `x-razorpay-event-id` for repeated events |
| Delivery | At least once, in any order. No answer within 5 seconds counts as failed. Repeated for 24 hours, then the webhook is switched off |
| Late payments | A bank can confirm up to 3 days later |
| Refund | Razorpay keeps its fee. The money arrives after several working days |
| Fee | 2 percent plus GST on the fee |

| Create an order | `POST /v1/orders` at `https://api.razorpay.com`, Basic login with key id and key secret. `receipt` has at most 40 characters and must be new each time |
| Ask for payments | `GET /v1/orders/{id}/payments`. A payment that counts has the status `captured`. New accounts capture by themselves |
| Paid event | `order.paid`, with the payment in `payload.payment.entity` |
| Refund events | `refund.created`, `refund.processed`, `refund.failed`, `refund.speed_changed`. The payment in the event has `refund_status` `partial` or `full` |
| Checkout | `https://checkout.razorpay.com/v1/checkout.js`. It answers with payment id, order id and signature |

Not confirmed on the pages read: all domains the checkout loads from, and the website texts that Razorpay demands. The payment page allows `https://*.razorpay.com`. Tasks 3.1 and 6.1 settle both.

The code was built and tested against a stand-in for Razorpay in `tools/test-stack`, made from these facts. No request has gone to Razorpay yet.

## Goals / Non-Goals

**Goals:** nobody pays without getting an interview, nobody gets one without paying, and nobody's data reaches recruiters without a clear yes.

**Non-Goals:** other currencies, other payment services, several prices.

## Decisions

**1. A table `open_interviews`, not a hidden job.** An interview has either an application or an open interview, checked by the database. A fake job in a fake organization would weaken the access rules that exist.

**2. Order of steps: resume, consent, payment, questions, call.** The resume goes to the engine only after consent, as today. If the resume cannot be read or no skills are found, the candidate uploads another one without paying again.
Not chosen: questions before payment. Each unpaid try would use Groq's small limit per minute.

**3. The engine picks the skills.** It already reads a list of skills from every resume. It takes the 3 with the most evidence in projects and work, and the plan then works as for a job: 3 skills, 2 questions each. The candidate sees the skills before the call starts.
Not chosen: the original practice interview without levels. Its result has no points per skill, so recruiters could not read both kinds in the same way.

**4. One function marks an order as paid,** and three ways lead to it: the signed answer of the checkout, the webhook, and a question to Razorpay when the candidate opens an unpaid page. Each checks order, amount and currency. The function can run many times and has an effect once. The browser's word alone never opens an interview.

**5. The webhook is stored, checked and answered in one step.** Its signature is checked over the raw body before anything is read. Its address is `/api/v1/payments/webhook`. It has its own size limit, no login and no origin check. Event ids are stored for 30 days to ignore repeats. It only acts on `order.paid` and on refunds.

**6. The price is fixed on the server** and stored with the order. The browser never sends an amount.

**7. One payment is one interview.** It stays usable until the interview is completed, also after a technical failure or a broken call. A new try costs again and is a new entry. Refunds are made by hand in Razorpay's dashboard. A refund that arrives by webhook closes an interview that has not started, and is only noted on a finished one.

**8. A consent text of its own.** It says that recruiters of all organizations on this platform can see name, contact details, resume, answers, scores and recording, that the interview is a test and no promise of a job, and what withdrawal does to the payment. As the owner decided for job interviews, it names no outside company.

**9. Recruiters see an entry only when the interview is completed and scored.** The recording follows the same 90 days. Every opening of a resume or recording is in the audit log, as today. Recruiters exist only by invitation of a platform admin, which limits who can look.

**10. The status belongs to an organization.** Otherwise one company's Rejected would show for all others. Statuses are the same four. Rejected sends no email here, because the candidate did not apply to that organization.

**11. Newest first, with a search by skill.** The score is shown, but there is no rank.

**12. Razorpay's script loads only on the payment page.** The rules for scripts in `next.config.ts` get an exception for this one path. The interview page with camera and microphone stays without outside scripts.

## Risks / Trade-offs

- [Charging candidates can look like selling jobs, and may fall under special rules] -> The page says "test interview, no job guaranteed" before payment. A lawyer must check this before it goes live.
- [Payment works but the interviewer is out of capacity: LiveKit's 1,000 free minutes, Groq's 8,000 tokens a minute] -> The paid interview stays open for another day. Selling starts only after a real interview has passed.
- [Every recruiter can contact these candidates] -> Openings are logged, and a platform admin can disable a recruiter.
- [Razorpay's checkout may need more domains than documented] -> Task 3.1 finds them in test mode.
- [The webhook meets a sleeping server and gets no answer in 5 seconds] -> Razorpay repeats it, and the signed answer of the checkout usually opens the interview first.

## Migration Plan

Add tables, then deploy the engine, the interviewer, the API and the web app with test keys and the feature switched off for candidates (`OPEN_INTERVIEWS=off`, the default). Try it on the live site in test mode, then change to live keys. Going back hides the pages; paid interviews stay in the database.
