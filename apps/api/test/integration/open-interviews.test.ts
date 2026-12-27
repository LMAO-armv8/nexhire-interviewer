import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CURRENT_CONSENT, CURRENT_OPEN_CONSENT } from '@app/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assessment, unfinished } from '../support/assessment.js'
import { admin, Client, env, mailsTo, newCandidate, refuseMail } from '../support/helpers.js'
import { appliedInterview, newInterview, newOrganization, newRecruiter, otherApi, scoreInterview, setUpStaff, stored, through } from '../support/interviews.js'
import { agreeOpen, deliver, ordered, ordersAtRazorpay, paidOpen, payAtRazorpay, paymentOf, razorpayDown, refundAtRazorpay, startOpen, uploaded } from '../support/open-interviews.js'

type Signed = Awaited<ReturnType<typeof newCandidate>>
let boss: Signed, recA: Signed, recA2: Signed, recB: Signed, orgA: string, orgB: string
const code = (r: { status: number; body: { error: { code: string } } }) => [r.status, r.body.error.code]
const checkout = (who: Signed, id: string) => who.client.post(`/open-interviews/${id}/checkout`)
const statusOf = async (id: string) => (await admin.query('select status from public.interviews where id = $1', [id])).rows[0].status
const log = () => readFileSync(resolve(import.meta.dirname, '../../../../.stack/api.log'), 'utf8')
const audit = async (action: string, id: string) => (await admin.query(`select actor_user_id, metadata from public.audit_logs where action = $1 and metadata ->> 'interviewId' = $2 order by created_at`, [action, id])).rows

beforeAll(async () => {
  boss = await setUpStaff()
  orgA = await newOrganization(boss, 'Acme')
  orgB = await newOrganization(boss, 'Globex')
  ;[recA, recA2, recB] = await Promise.all([newRecruiter(boss, orgA), newRecruiter(boss, orgA), newRecruiter(boss, orgB)])
})
afterAll(() => admin.end())

describe('Starting an interview without a job', () => {
  it('needs a real resume and shows its own consent text', async () => {
    const who = await newCandidate()
    expect(code(await startOpen(who.client, Buffer.from('not a pdf')))).toEqual([400, 'RESUME_NOT_ACCEPTED'])
    expect(code(await who.client.post('/candidate/open-interviews', { uploadId: randomUUID(), fileName: 'a.pdf' }))).toEqual([409, 'RESUME_MISSING'])
    const { status, body: { id } } = await startOpen(who.client)
    expect(status).toBe(201)
    expect((await who.client.get(`/interviews/${id}`)).body).toMatchObject({
      status: 'PENDING', organizationName: null, consentText: CURRENT_OPEN_CONSENT,
      payment: { paid: false, refunded: false }, open: { resumeName: 'Asha Rao.pdf', skills: [], scoring: 'WAITING' },
    })
    expect(await stored(`resumes/open/${id}/`)).toHaveLength(1)
    expect(code(await who.client.post(`/interviews/${id}/consent`, { version: CURRENT_CONSENT.version }))).toEqual([409, 'CONSENT_OUTDATED'])
    expect((await agreeOpen(who.client, id)).status).toBeLessThan(300)
  })
  it('leads to the unfinished one instead of a second one', async () => {
    const who = await newCandidate()
    const starts = await Promise.all([startOpen(who.client), startOpen(who.client)])
    const ids = new Set(starts.map((r) => r.body.id))
    expect(ids.size).toBe(1)
    const [id] = ids
    expect((await startOpen(who.client)).body.id).toBe(id)
    expect(await stored(`resumes/open/${id}/`)).toHaveLength(1)
    expect((await who.client.get('/candidate/open-interviews')).body).toMatchObject({ available: true, interviews: [{ id, status: 'PENDING', paid: false, deletionPending: false }] })
  })
  it('is only for candidates, and nobody else reaches the interview', async () => {
    const [who, other] = await Promise.all([newCandidate(), newCandidate()])
    const { id } = (await startOpen(who.client)).body
    expect((await recA.client.post('/candidate/open-interviews', { uploadId: randomUUID(), fileName: 'a.pdf' })).status).toBe(403)
    expect((await new Client().get('/candidate/open-interviews')).status).toBe(401)
    expect((await other.client.get(`/interviews/${id}`)).status).toBe(404)
    expect((await recA.client.get(`/interviews/${id}`)).status).toBeGreaterThanOrEqual(403)
    await agreeOpen(who.client, id)
    for (const path of ['checkout', 'score']) expect((await other.client.post(`/open-interviews/${id}/${path}`)).status).toBeGreaterThanOrEqual(404)
    expect(code(await other.client.post(`/open-interviews/${id}/payment`, { paymentId: 'pay_1', signature: 'a'.repeat(64) }))).toEqual([404, 'INTERVIEW_NOT_FOUND'])
    expect(code(await other.client.post(`/open-interviews/${id}/resume`, await uploaded(other.client)))).toEqual([404, 'INTERVIEW_NOT_FOUND'])
    expect((await other.client.get('/candidate/open-interviews')).body.interviews).toEqual([])
  })
  it('can take another resume before there are questions, and keeps only that one', async () => {
    const who = await newCandidate()
    const { id } = (await startOpen(who.client)).body
    const before = await stored(`resumes/open/${id}/`)
    const r = await who.client.post(`/open-interviews/${id}/resume`, { ...(await uploaded(who.client)), fileName: 'New.pdf' })
    expect(r.body.open.resumeName).toBe('New.pdf')
    const after = await stored(`resumes/open/${id}/`)
    expect(after).toHaveLength(1)
    expect(after).not.toEqual(before)
    await agreeOpen(who.client, id)
    const { orderId } = (await checkout(who, id)).body
    await deliver((await payAtRazorpay(orderId)).event)
    await admin.query('insert into engine.sessions (id) values ($1)', [id])
    expect(code(await who.client.post(`/open-interviews/${id}/resume`, await uploaded(who.client)))).toEqual([409, 'RESUME_IN_USE'])
    expect(await stored(`resumes/open/${id}/`)).toEqual(after)
  })
  it('and an earlier interview with a job, which is free, are two things', async () => {
    const who = await newCandidate()
    const job = await newInterview(who.id, orgA)
    for (const path of ['checkout', 'payment', 'score', 'resume']) {
      const body = path === 'payment' ? { paymentId: 'p', signature: 'a'.repeat(64) } : path === 'resume' ? await uploaded(who.client) : {}
      expect((await who.client.post(`/open-interviews/${job}/${path}`, body)).status).toBeGreaterThanOrEqual(404)
    }
    expect((await who.client.get(`/interviews/${job}`)).body).toMatchObject({ open: null, payment: null, consentText: CURRENT_CONSENT })
    expect(code(await who.client.post(`/interviews/${job}/consent`, { version: CURRENT_OPEN_CONSENT.version }))).toEqual([409, 'CONSENT_OUTDATED'])
  })
})

describe('Paying', () => {
  const closed = async (who: Signed, id: string) => {
    expect(code(await who.client.post(`/interviews/${id}/prepare`))).toEqual([409, 'PAYMENT_REQUIRED'])
    expect(code(await who.client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' }))).toEqual([409, 'PAYMENT_REQUIRED'])
  }
  it('comes after consent, and the server decides the price', async () => {
    const who = await newCandidate()
    const { id } = (await startOpen(who.client)).body
    expect(code(await checkout(who, id))).toEqual([409, 'CONSENT_REQUIRED'])
    await agreeOpen(who.client, id)
    await closed(who, id)
    const { body } = await who.client.post(`/open-interviews/${id}/checkout`, { amount: 100 })
    expect(body).toEqual({ paid: false, keyId: env.RAZORPAY_KEY_ID, orderId: expect.stringMatching(/^order_/), amount: 29900, currency: 'INR', prefill: { name: 'Asha Rao', email: who.email, contact: '' } })
    expect((await ordersAtRazorpay()).find((o) => o.id === body.orderId)).toMatchObject({ amount: 29900, notes: { interview_id: id } })
    await closed(who, id)
  })
  it('uses one order in two tabs', async () => {
    const who = await newCandidate()
    const { id } = (await startOpen(who.client)).body
    await agreeOpen(who.client, id)
    const [one, two] = await Promise.all([checkout(who, id), checkout(who, id)])
    expect(one.body.orderId).toBe(two.body.orderId)
    expect((await checkout(who, id)).body.orderId).toBe(one.body.orderId)
  })
  it('opens the interview only with the right signature for this order', async () => {
    const [who, other] = await Promise.all([newCandidate(), newCandidate()])
    const [mine, theirs] = await Promise.all([ordered(who.client), ordered(other.client)])
    const [paid, foreign] = await Promise.all([payAtRazorpay(mine.orderId), payAtRazorpay(theirs.orderId)])
    const confirm = (body: unknown) => who.client.post(`/open-interviews/${mine.id}/payment`, body)
    for (const { paymentId, signature } of [{ ...paid, signature: 'a'.repeat(64) }, { ...foreign, signature: paid.signature }, foreign]) {
      expect(code(await confirm({ paymentId, signature }))).toEqual([409, 'PAYMENT_NOT_VERIFIED'])
    }
    expect((await confirm({ paymentId: paid.paymentId, signature: 'x' })).status).toBe(400)
    await closed(who, mine.id)
    const { paymentId, signature } = paid
    expect((await confirm({ paymentId, signature })).status).toBe(204)
    expect((await confirm({ paymentId, signature })).status).toBe(204)
    expect(await paymentOf(mine.id)).toEqual({ order_id: mine.orderId, payment_id: paymentId, paid: true, refunded: false })
    expect((await who.client.get(`/interviews/${mine.id}`)).body.payment.paid).toBe(true)
    expect((await checkout(who, mine.id)).body).toEqual({ paid: true })
  })
  it('works through the webhook when the browser is gone', async () => {
    const who = await newCandidate()
    const { id, orderId } = await ordered(who.client)
    const { event, paymentId } = await payAtRazorpay(orderId)
    expect(await deliver(event)).toBe(200)
    expect(await paymentOf(id)).toMatchObject({ payment_id: paymentId, paid: true })
    // Again, and the same payment as another event.
    expect(await deliver(event)).toBe(200)
    expect(await deliver({ ...event, headers: { ...event.headers, 'x-razorpay-event-id': randomUUID() } })).toBe(200)
    expect(await paymentOf(id)).toMatchObject({ payment_id: paymentId, paid: true })
  })
  it('is found at Razorpay when browser and webhook both failed', async () => {
    const who = await newCandidate()
    const { id, orderId } = await ordered(who.client)
    await payAtRazorpay(orderId, { status: 'authorized' })
    expect((await checkout(who, id)).body).toMatchObject({ paid: false, orderId })
    await payAtRazorpay(orderId)
    expect((await checkout(who, id)).body).toEqual({ paid: true })
  })
  it('refuses a webhook that is not from Razorpay', async () => {
    const who = await newCandidate()
    const { id, orderId } = await ordered(who.client)
    const { event } = await payAtRazorpay(orderId)
    const { 'x-razorpay-signature': signature, ...unsigned } = event.headers as { 'x-razorpay-signature': string }
    const forged = [
      { ...event, headers: unsigned }, { ...event, headers: { ...unsigned, 'x-razorpay-signature': signature.replace(/^./, (c) => c === 'a' ? 'b' : 'a') } },
      { ...event, body: `${event.body} ` }, { ...event, body: event.body.replace(orderId, 'order_other') },
    ]
    for (const e of forged) expect(await deliver(e)).toBe(401)
    expect(await deliver({ body: '', headers: {} })).toBe(401)
    expect((await deliver({ body: 'x'.repeat(300_000), headers: event.headers }))).toBe(413)
    expect((await paymentOf(id)).paid).toBe(false)
  })
  it('does not count another amount or an unknown order, and tells the owner', async () => {
    const who = await newCandidate()
    const { id, orderId } = await ordered(who.client)
    const wrong = await payAtRazorpay(orderId, { amount: 100 })
    expect(await deliver(wrong.event)).toBe(200)
    expect((await checkout(who, id)).body.paid).toBe(false)
    await admin.query('delete from public.interview_payments where order_id = $1', [orderId])
    expect(await deliver((await payAtRazorpay(orderId)).event)).toBe(200)
    await closed(who, id)
    const lines = log()
    expect(lines).toContain(`Check payment ${wrong.paymentId} by hand`)
    expect(lines).toContain('WRONG_AMOUNT')
    expect(lines).toContain('UNKNOWN_ORDER')
  })
  it('stores and logs nothing about cards or people', async () => {
    const { rows } = await admin.query('select (select json_agg(p) from public.interview_payments p)::text || (select json_agg(e) from app_private.payment_events e)::text as all')
    // The end of the card number stands alone. Inside a random id the same digits mean nothing.
    const secret = /.{0,40}(Secret Cardholder|\b1111\b|payer@example|9999999999|local-(key|webhook)-secret).{0,40}/g
    expect('"card":{"last4":"1111"} a1111b').toMatch(secret)
    for (const text of [rows[0].all, log()]) expect(text.match(secret) ?? []).toEqual([])
  })
  it('says clearly when Razorpay cannot be reached', async () => {
    const who = await newCandidate()
    const { id } = (await startOpen(who.client)).body
    await agreeOpen(who.client, id)
    await razorpayDown(true)
    try {
      expect(code(await checkout(who, id))).toEqual([503, 'PAYMENT_UNAVAILABLE'])
    } finally { await razorpayDown(false) }
    expect((await checkout(who, id)).body.paid).toBe(false)
  })
  it('switched off: nothing new is sold, and a paid interview still works', async () => {
    const who = await newCandidate()
    const { id, orderId } = await ordered(who.client)
    await otherApi(4110, { OPEN_INTERVIEWS: 'off' }, async (base) => {
      const client = through(who.client, base)
      expect((await client.get('/candidate/open-interviews')).body).toMatchObject({ available: false, interviews: [{ id }] })
      expect(code(await client.post('/candidate/open-interviews', { uploadId: randomUUID(), fileName: 'a.pdf' }))).toEqual([409, 'NOT_AVAILABLE'])
      expect(code(await client.post(`/open-interviews/${id}/checkout`))).toEqual([409, 'NOT_AVAILABLE'])
      expect(await deliver((await payAtRazorpay(orderId)).event, base)).toBe(200)
      expect((await client.post(`/open-interviews/${id}/checkout`)).body).toEqual({ paid: true })
    })
    await otherApi(4110, { RAZORPAY_KEY_SECRET: '' }, async (base) => {
      const second = await newCandidate()
      const { id: other } = (await startOpen(second.client)).body
      await agreeOpen(second.client, other)
      expect((await through(second.client, base).post(`/open-interviews/${other}/checkout`)).status).toBeGreaterThanOrEqual(500)
    })
  })
  it('a refund closes an interview that has not started and deletes its resume', async () => {
    const who = await newCandidate()
    const { id, paymentId } = await paidOpen(who.client)
    expect(await deliver(await refundAtRazorpay(paymentId, 50))).toBe(200)
    expect(await statusOf(id)).toBe('PENDING')
    expect(await deliver(await refundAtRazorpay(paymentId))).toBe(200)
    expect(await statusOf(id)).toBe('WITHDRAWN')
    expect(await paymentOf(id)).toMatchObject({ paid: true, refunded: true })
    expect(await stored(`resumes/open/${id}/`)).toEqual([])
    expect((await who.client.get('/candidate/open-interviews')).body.interviews).toMatchObject([{ id, status: 'WITHDRAWN', refunded: true, deletionPending: false }])
    // They can start and pay again.
    expect((await startOpen(who.client)).body.id).not.toBe(id)
  })
  it('a refund that arrives before the payment has the same result', async () => {
    const who = await newCandidate()
    const { id, orderId } = await ordered(who.client)
    const paid = await payAtRazorpay(orderId)
    await deliver(await refundAtRazorpay(paid.paymentId))
    await deliver(paid.event)
    expect(await statusOf(id)).toBe('WITHDRAWN')
    expect(await paymentOf(id)).toMatchObject({ paid: true, refunded: true })
  })
  it('a refund after the start is only noted', async () => {
    const who = await newCandidate()
    const { id, paymentId } = await paidOpen(who.client)
    expect((await who.client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' })).status).toBeLessThan(300)
    await deliver(await refundAtRazorpay(paymentId))
    expect(await statusOf(id)).toBe('IN_PROGRESS')
    expect((await paymentOf(id)).refunded).toBe(true)
  })
  it('a payment for an interview that was withdrawn meanwhile is reported', async () => {
    const who = await newCandidate()
    const { id, orderId } = await ordered(who.client)
    expect((await who.client.post(`/interviews/${id}/withdrawal`)).status).toBeLessThan(300)
    const { event, paymentId } = await payAtRazorpay(orderId)
    expect(await deliver(event)).toBe(200)
    expect(log()).toContain(`Check payment ${paymentId} by hand`)
    expect(code(await checkout(who, id))).toEqual([409, 'INTERVIEW_CLOSED'])
  })
  it('only the webhook works without our origin', async () => {
    const r = await fetch('http://127.0.0.1:4100/api/v1/candidate/open-interviews', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(r.status).toBe(403)
  })
})

describe('Talent', () => {
  const list = async (by: Signed, query = '') => (await by.client.get(`/talent${query}`)).body
  const ids = async (by: Signed, query = '') => (await list(by, query)).entries.map((e: { id: string }) => e.id)
  const done = async (result = assessment) => {
    const who = await newCandidate()
    const { id } = await paidOpen(who.client)
    await scoreInterview(id, result)
    return { who, id }
  }
  const set = (by: Signed, id: string, organizationId: string, status: string, email = false) => by.client.patch(`/talent/${id}/status`, { organizationId, status, email })

  it('shows a scored interview to recruiters of every organization, and to nobody else', async () => {
    const { who, id } = await done()
    for (const by of [recA, recB]) expect(await ids(by)).toContain(id)
    const skills = [...new Set(assessment.questions.map((q) => q.skill))]
    const entry = (await list(recB)).entries.find((e: { id: string }) => e.id === id)
    expect(entry).toMatchObject({ fullName: 'Asha Rao', skills, score: assessment.score, levelReached: assessment.level_reached, finished: true, statuses: [{ organizationId: orgB, status: 'NEW' }] })
    const details = (await recB.client.get(`/talent/${id}`)).body
    expect(details).toMatchObject({
      candidate: { fullName: 'Asha Rao', email: who.email }, resumeName: 'Asha Rao.pdf', result: { score: assessment.score },
      decisions: [{ organizationId: orgB, status: 'NEW', statusChange: null, emails: [] }],
    })
    expect(details).not.toHaveProperty('resumeId')
    expect((await who.client.get('/talent')).status).toBe(403)
    expect((await boss.client.get('/talent')).status).toBe(403)
    expect(code(await recA.client.get('/talent/none'))).toEqual([404, 'TALENT_NOT_FOUND'])
  })
  it('leaves out unpaid, unfinished and unscored interviews', async () => {
    const [unpaid, paid, unscored] = await Promise.all([newCandidate(), newCandidate(), newCandidate()])
    const { id: a } = await ordered(unpaid.client)
    const { id: b } = await paidOpen(paid.client)
    const { id: c } = await paidOpen(unscored.client)
    await admin.query(`update public.interviews set status = 'COMPLETED', completed_at = now() where id = $1`, [c])
    const seen = await ids(recA)
    for (const id of [a, b, c]) {
      expect(seen).not.toContain(id)
      expect((await recA.client.get(`/talent/${id}`)).status).toBe(404)
      expect((await recA.client.post(`/talent/${id}/resume/open`)).status).toBe(404)
      expect((await set(recA, id, orgA, 'SHORTLISTED')).status).toBe(404)
    }
  })
  it('keeps applications private to their organization', async () => {
    const { who, id } = await done()
    const job = await appliedInterview(recA, who, orgA)
    await scoreInterview(job.id, unfinished)
    const seen = await ids(recB)
    expect(seen).toContain(id)
    expect(seen).not.toContain(job.id)
    expect((await recB.client.get(`/talent/${job.id}`)).status).toBe(404)
    expect((await recB.client.get(`/applications/${job.application}`)).status).toBe(404)
    expect((await recB.client.get(`/interviews/${job.id}/recording`)).status).toBe(404)
    // Consent to an interview with a job gives nothing to other organizations.
    const only = await newCandidate()
    const { id: jobOnly } = await appliedInterview(recA, only, orgA)
    await only.client.post(`/interviews/${jobOnly}/consent`, { version: CURRENT_CONSENT.version })
    await scoreInterview(jobOnly, assessment)
    expect((await recB.client.get(`/talent/${jobOnly}`)).status).toBe(404)
  })
  it('finds a skill, whatever its spelling, and gives pages', async () => {
    const { id } = await done()
    const skill = assessment.questions[0]!.skill
    expect(await ids(recA, `?skill=${encodeURIComponent(skill.toUpperCase().slice(0, 3))}`)).toContain(id)
    expect(await list(recA, '?skill=%25')).toMatchObject({ entries: [], total: 0 })
    expect(await list(recA, `?skill=${encodeURIComponent(`' or true --`)}`)).toMatchObject({ entries: [], total: 0 })
    const all = await list(recA)
    expect(all.total).toBe(all.entries.length)
    expect(await list(recA, '?page=2')).toMatchObject({ entries: [], total: all.total, page: 2 })
    expect((await list(recA, '?page=x')).page).toBe(1)
    const times = all.entries.map((e: { completedAt: string }) => e.completedAt)
    expect(times).toEqual([...times].sort().reverse())
  })
  it('logs who opens the resume before giving the link', async () => {
    const { id } = await done()
    const { body } = await recB.client.post(`/talent/${id}/resume/open`)
    expect(Buffer.from(await (await fetch(body.url)).arrayBuffer()).toString('latin1')).toContain('Skills: SQL')
    expect(await audit('open_interview.resume_opened', id)).toEqual([{ actor_user_id: recB.id, metadata: { interviewId: id } }])
  })
  it('each organization decides for itself, and each decision can send an email', async () => {
    const { who, id } = await done()
    const a = await set(recA, id, orgA, 'SHORTLISTED', true)
    expect(a.body.decisions).toEqual([{ organizationId: orgA, organizationName: expect.stringContaining('Acme'), status: 'SHORTLISTED', statusChange: { by: 'Ravi Recruiter', at: expect.any(String) }, emails: [{ status: 'SHORTLISTED', sentAt: expect.any(String) }] }])
    const b = await set(recB, id, orgB, 'REJECTED', true)
    expect(b.body.decisions).toMatchObject([{ organizationId: orgB, status: 'REJECTED', emails: [{ status: 'REJECTED', sentAt: expect.any(String) }] }])
    expect(JSON.stringify(b.body)).not.toContain('SHORTLISTED')
    expect(JSON.stringify(await list(recB))).not.toContain(orgA)
    const about = (await mailsTo(who.email, '')).filter((m) => m.Subject.includes('test interview'))
    // The newest is first.
    expect(about).toMatchObject([{ Subject: expect.stringMatching(/ about your test interview$/), ReplyTo: recB.email }, { Subject: expect.stringMatching(/^Acme .* has shortlisted you/), ReplyTo: recA.email }])
    // Not again, also not from a colleague.
    expect((await recA2.client.post(`/talent/${id}/status-email`, { organizationId: orgA, status: 'SHORTLISTED' })).status).toBe(200)
    expect((await mailsTo(who.email, 'Acme'))).toHaveLength(1)
    expect(code(await recB.client.post(`/talent/${id}/status-email`, { organizationId: orgB, status: 'HIRED' }))).toEqual([409, 'STATUS_CHANGED'])
    // Nobody decides for another organization.
    expect(code(await set(recB, id, orgA, 'HIRED', true))).toEqual([404, 'TALENT_NOT_FOUND'])
    expect((await audit('open_interview.status_changed', id)).map((r) => [r.actor_user_id, r.metadata.from, r.metadata.to])).toEqual([[recA.id, 'NEW', 'SHORTLISTED'], [recB.id, 'NEW', 'REJECTED']])
    // The candidate gets no hint in the app.
    expect(JSON.stringify([(await who.client.get('/candidate/open-interviews')).body, (await who.client.get(`/interviews/${id}`)).body])).not.toMatch(/SHORTLISTED|REJECTED|"score"/)
  })
  it('keeps the status when the email fails, and can send it later', async () => {
    const { who, id } = await done()
    await refuseMail(true)
    try {
      expect((await set(recA, id, orgA, 'HIRED', true)).body.decisions).toMatchObject([{ status: 'HIRED', emails: [{ status: 'HIRED', sentAt: null }] }])
    } finally { await refuseMail(false) }
    expect((await recA.client.post(`/talent/${id}/status-email`, { organizationId: orgA, status: 'HIRED' })).body.decisions[0].emails).toEqual([{ status: 'HIRED', sentAt: expect.any(String) }])
    expect(await mailsTo(who.email, 'Good news')).toHaveLength(1)
  })
  it('a withdrawal hides and deletes everything but the payment', async () => {
    const { who, id } = await done()
    await set(recA, id, orgA, 'SHORTLISTED', true)
    expect((await who.client.post(`/interviews/${id}/withdrawal`)).status).toBeLessThan(300)
    for (const by of [recA, recB]) {
      expect(await ids(by)).not.toContain(id)
      expect((await by.client.get(`/talent/${id}`)).status).toBe(404)
      expect((await by.client.post(`/talent/${id}/resume/open`)).status).toBe(404)
    }
    expect(await stored(`resumes/open/${id}/`)).toEqual([])
    const { rows: [left] } = await admin.query(`select (select count(*) from public.interview_results where interview_id = $1)::int as results,
      (select count(*) from public.open_interview_statuses where interview_id = $1)::int as statuses, (select count(*) from public.status_emails where interview_id = $1)::int as emails`, [id])
    expect(left).toEqual({ results: 0, statuses: 0, emails: 0 })
    expect((await paymentOf(id)).paid).toBe(true)
  })
  it('an unpaid interview can be deleted before consent', async () => {
    const who = await newCandidate()
    const { id } = (await startOpen(who.client)).body
    expect((await who.client.post(`/interviews/${id}/withdrawal`)).status).toBeLessThan(300)
    expect(await stored(`resumes/open/${id}/`)).toEqual([])
  })
})
