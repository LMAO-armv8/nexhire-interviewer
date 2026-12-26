# NexHire landing page

This folder is the public website of NexHire. It has a simple first page. **Your task is to turn it into the
finished landing page.** You need nothing else: no other code, no keys, no account.

## The product

NexHire holds the first job interview by voice. A company creates a job and sends its link. A candidate applies with
a resume. A recruiter approves the interview, and an AI interviewer asks questions that fit the job and the resume.
The recruiter then sees scores with reasons, a ranking and the recording, and decides who goes on.

It is live at https://interview.nexhire.space.

| Visitor | Wants to know | Should do |
|---|---|---|
| Recruiter or owner of a small company in India (first) | Does it save time, and can I trust the scores? | Contact us. Recruiters are invited, they cannot register themselves |
| Candidate | What happens in the interview, and is it fair to me? | Sign in, or open the job link from the company |

Many candidates speak simple English with some Telugu. Use short sentences and common words.

## What the page needs

1. **Start:** what it is in one sentence, for whom, and one main button.
2. **How it works:** job link, application, approval, interview, decision.
3. **For recruiters:** questions from the resume, four levels (basic, intermediate, advanced, expert), scores with reasons, ranking, recording.
4. **For candidates:** take it when it suits you, ask the interviewer to repeat, English mixed with Telugu is fine, accent and grammar are not scored.
5. **Fair and private:** people decide and the AI never rejects anyone, candidates agree before they are recorded, recordings are deleted after 90 days, candidates can withdraw.
6. **Questions and answers:** what you need (camera, microphone, quiet place), how long it takes, who sees the result.
7. **Contact**, and links to sign in for candidates and for recruiters.

The payment service also asks for pages about prices, refunds, terms, privacy and contact. Prepare them with the text
"Text follows". A lawyer writes the texts.

## Rules

- **Only true statements.** No invented customers, reviews, numbers, logos or awards. Ask the owner if a fact is missing.
- Do not offer the paid test interview for 299 rupees yet. It is still being tested.
- Keep these two links: `https://interview.nexhire.space/candidate/login` and `https://interview.nexhire.space/admin/login`.
- Use only pictures and fonts that we may use, and keep them in this folder, not on other servers.
- No tracking, no cookies and no forms that send data without asking the owner first.

## Look

Calm and plain, like the app. The colors are at the top of `src/style.css`; the app uses the font Hanken Grotesk, which
is free. It must work from 360 pixels wide, with the keyboard only, and in current Chrome, Safari, Firefox and Edge.

## Work on it

Install Node.js 22 or later, then in this folder:

    npm install
    npm run dev      # shows the page at http://localhost:3100 and follows your changes
    npm run check    # builds the page into dist and checks titles, headings, pictures and links

- `index.html` is the start page. Every other HTML file here becomes a page too: `pricing.html` is shown at `/pricing`.
- Styles go into `src/`. Pictures and other files go into `public/`; `public/logo.svg` is shown at `/logo.svg`.
- Another tool such as Astro or React is fine, as long as `npm run check` still passes and `npm run build` still writes a finished static website into `dist`.
- Leave `wrangler.json` and `public/_headers` as they are. They belong to publishing.

## Finished when

- `npm run check` passes.
- Lighthouse in Chrome shows at least 90 for performance and accessibility on a phone.
- The owner has read every text.

Send the folder back without `node_modules` and `dist`.

## For the owner: publishing

A push to `main` publishes this folder at https://landing.nexhire.space, which search engines do not list.

`nexhire.space` itself still shows the old WordPress website. To show this page there instead, add this line to
`routes` in `wrangler.json` and push:

    { "pattern": "nexhire.space/*", "zone_name": "nexhire.space" }

This hides **all** pages of the old website, also its administration. Nothing is deleted there: take the line out again
and the old website is back.

## Pictures and fonts

| File | Source | License |
|---|---|---|
| `public/photos/listening*` | [Dushyant patel](https://unsplash.com/photos/a-man-sitting-in-a-chair-with-his-hand-on-his-chin-EoQqxnOpU2k), wall recolored | Unsplash |
| `public/photos/considering*` | [Dollar Gill](https://unsplash.com/photos/woman-in-white-crew-neck-t-shirt-sitting-on-chair-JTRHm5CFD98) | Unsplash |
| `public/photos/laptop-outside*` | [Sanket Mishra](https://unsplash.com/photos/a-woman-sitting-on-a-bench-using-a-laptop-computer-y-miw5N0IEQ) | Unsplash |
| `public/fonts/anek-telugu-*` | Anek Telugu by Ek Type, only the letters for English and Telugu | OFL, beside the fonts |
| `public/fonts/hanken-grotesk*` | Hanken Grotesk, the font of the app | OFL, beside the fonts |

The header and the footer stand in every HTML file. Change them in all of them.
