import { APPLICATION_STATUSES, interviewEmailText, openStatusEmailText, statusEmailText } from '@app/contracts'
import { expect, it } from 'vitest'
import { emailHtml } from '../../src/mail/resend.sender.js'

it('each status email names the job and the organization, and never a score or the AI', () => {
  for (const status of APPLICATION_STATUSES) {
    const { subject, paragraphs } = statusEmailText(status, { candidateName: 'Asha Rao', jobTitle: 'Data engineer', organizationName: 'Acme' })
    const text = paragraphs.join(' ')
    expect(subject).toContain('Data engineer at Acme')
    expect(text).toMatch(/^Hello Asha Rao, .*Data engineer/)
    expect(text).toContain('Acme')
    expect(`${subject} ${text}`).not.toMatch(/score|rank|\bAI\b|\d/i)
  }
})

it('the emails about an interview without a job do not speak of an application', () => {
  for (const status of APPLICATION_STATUSES) {
    const { subject, paragraphs } = openStatusEmailText(status, { candidateName: 'Asha Rao', organizationName: 'Acme' })
    expect(subject).toContain('Acme')
    expect(subject).toContain('test interview')
    expect(paragraphs[0]).toBe('Hello Asha Rao,')
    expect(`${subject} ${paragraphs.join(' ')}`).not.toMatch(/application|applied|score|rank|\bAI\b|\d/i)
  }
})

it('the email about an interview has a link to it', () => {
  const text = interviewEmailText({ candidateName: 'Asha Rao', jobTitle: 'Data engineer', organizationName: 'Acme' }, 'https://x.test/a')
  expect(text.subject).toBe('Your interview: Data engineer at Acme')
  expect(emailHtml(text)).toContain('<a href="https://x.test/a">Go to your interview</a>')
})

it('names cannot add HTML to an email', () => {
  expect(emailHtml({ subject: '', paragraphs: [`<img src=x onerror='a("&")'>`] })).toContain('>&lt;img src=x onerror=&#39;a(&quot;&amp;&quot;)&#39;&gt;</p>')
})
