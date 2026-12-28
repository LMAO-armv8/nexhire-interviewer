export interface ConsentText {
  version: string
  title: string
  intro: string
  points: string[]
  /** The outside services that get interview data, and what each gets. Only in the versions that named them. */
  providersTitle?: string
  providers?: { name: string; receives: string }[]
  withdraw: string
  agreement: string
}

/**
 * Every published version, oldest first. Never edit a published text: add a new
 * one, because stored consents point to the version that was accepted.
 * Every version from 2026-12-30 on has to name the administrators of the platform, because
 * the database lets them open recordings by the date in the version.
 * This is a draft until a lawyer has reviewed it.
 */
export const CONSENT_TEXTS: readonly [ConsentText, ...ConsentText[]] = [
  {
    version: '2026-12-25',
    title: 'Before your interview',
    intro: 'Please read this page. The interview starts only if you agree.',
    points: [
      'The interviewer is an AI. It is a computer program, not a person.',
      'We record your voice and your camera during the interview. The recording also has the voice of the AI.',
      'Recruiters of the hiring organization can see your recording, your answers and your scores.',
      'The AI gives scores to your answers. It does not use your video, your accent or your grammar. People make the hiring decision, not the AI.',
      'We delete the recording after 90 days. Your written answers and scores stay.',
    ],
    providersTitle: 'These companies help us run the interview',
    providers: [
      { name: 'LiveKit', receives: 'gets the sound of the live call and carries it between you and the AI.' },
      { name: 'Soniox', receives: 'gets your voice and turns it into text.' },
      { name: 'Groq', receives: 'gets the text of your resume and your answers. It writes the questions, the scores and the voice of the AI.' },
      { name: 'Google Cloud', receives: 'gets the recording of your voice and camera and stores it.' },
      { name: 'Supabase', receives: 'gets your account details, your answers as text, your scores and this consent, and stores them.' },
    ],
    withdraw: 'You can change your mind at any time. Open this page again and choose "Withdraw consent". We then delete your recording and close the interview.',
    agreement: 'I have read this. I agree to the AI interview and to the recording of my voice and camera.',
  },
  {
    version: '2026-12-27',
    title: 'Before your interview',
    intro: 'Please read this page. The interview starts only if you agree.',
    points: [
      'The interviewer is an AI. It is a computer program, not a person.',
      'We record your voice and your camera during the interview. The recording also has the voice of the AI.',
      'Recruiters of the hiring organization can see your recording, your answers and your scores.',
      'The AI gives scores to your answers. It does not use your video, your accent or your grammar. People make the hiring decision, not the AI.',
      'We delete the recording after 90 days. Your written answers and scores stay until the hiring organization deletes the job or you withdraw.',
    ],
    providersTitle: 'These companies help us run the interview',
    providers: [
      { name: 'LiveKit', receives: 'carries the sound of the live call and runs the program of the AI interviewer. It gets your voice, your answers as text, and the questions and facts from your resume that the AI uses.' },
      { name: 'Soniox', receives: 'gets your voice and turns it into text.' },
      { name: 'Groq', receives: 'gets your name, the text of your resume and your answers. It writes the questions, the scores and the voice of the AI.' },
      { name: 'Google Cloud', receives: 'gets the recording of your voice and camera and stores it.' },
      { name: 'Supabase', receives: 'gets your account details, your answers as text, your scores and this consent, and stores them.' },
    ],
    withdraw: 'You can change your mind at any time. Open this page again and choose "Withdraw consent". We then stop the interview and delete your recording, your answers and your scores.',
    agreement: 'I have read this. I agree to the AI interview and to the recording of my voice and camera.',
  },
  {
    version: '2026-12-28',
    title: 'Before your interview',
    intro: 'Please read this page. The interview starts only if you agree.',
    points: [
      'The interviewer is an AI. It is a computer program, not a person.',
      'We record your voice and your camera during the interview. The recording also has the voice of the AI.',
      'Recruiters of the hiring organization can see your recording, your answers and your scores.',
      'The AI gives scores to your answers. It does not use your video, your accent or your grammar. People make the hiring decision, not the AI.',
      'We delete the recording after 90 days. Your written answers and scores stay until the hiring organization deletes the job or you withdraw.',
    ],
    withdraw: 'You can change your mind at any time. Open this page again and choose "Withdraw consent". We then stop the interview and delete your recording, your answers and your scores.',
    agreement: 'I have read this. I agree to the AI interview and to the recording of my voice and camera.',
  },
  {
    version: '2026-12-30',
    title: 'Before your interview',
    intro: 'Please read this page. The interview starts only if you agree.',
    points: [
      'The interviewer is an AI. It is a computer program, not a person.',
      'We record your voice and your camera during the interview. The recording also has the voice of the AI.',
      'Recruiters of the hiring organization can see your recording, your answers and your scores.',
      'The administrators of this platform can see your name, your email address, your scores and your recording.',
      'The AI gives scores to your answers. It does not use your video, your accent or your grammar. People make the hiring decision, not the AI.',
      'We delete the recording after 90 days. Your written answers and scores stay until the hiring organization deletes the job or you withdraw.',
    ],
    withdraw: 'You can change your mind at any time. Open this page again and choose "Withdraw consent". We then stop the interview and delete your recording, your answers and your scores.',
    agreement: 'I have read this. I agree to the AI interview and to the recording of my voice and camera.',
  },
]

export const CURRENT_CONSENT: ConsentText = CONSENT_TEXTS[CONSENT_TEXTS.length - 1] ?? CONSENT_TEXTS[0]

/**
 * For interviews without a job, with the same rules. The database tells the two
 * kinds apart by the start of the version.
 */
export const OPEN_CONSENT_TEXTS: readonly [ConsentText, ...ConsentText[]] = [
  {
    version: 'open-2026-12-29',
    title: 'Before your test interview',
    intro: 'Please read this page. The interview starts only if you agree.',
    points: [
      'This is a test interview without a job. It is no application, and nobody promises you a job.',
      'The interviewer is an AI. It is a computer program, not a person.',
      'We record your voice and your camera during the interview. The recording also has the voice of the AI.',
      'Recruiters of all organizations on this platform can see your name, email address, phone number, headline, location, resume, answers, scores and recording. They can contact you.',
      'The AI gives scores to your answers. It does not use your video, your accent or your grammar. People decide whether to contact you, not the AI.',
      'We delete the recording after 90 days. Your resume, written answers and scores stay until you withdraw.',
    ],
    withdraw: 'You can change your mind at any time. Open this page again and choose "Withdraw consent". Recruiters then no longer see you here, and we delete your resume, recording, answers and scores. We keep a record of the payment. Withdrawing does not give you the money back.',
    agreement: 'I have read this. I agree to the AI interview, to the recording of my voice and camera, and that recruiters of all organizations on this platform can see them.',
  },
  {
    version: 'open-2026-12-30',
    title: 'Before your test interview',
    intro: 'Please read this page. The interview starts only if you agree.',
    points: [
      'This is a test interview without a job. It is no application, and nobody promises you a job.',
      'The interviewer is an AI. It is a computer program, not a person.',
      'We record your voice and your camera during the interview. The recording also has the voice of the AI.',
      'Recruiters of all organizations on this platform can see your name, email address, phone number, headline, location, resume, answers, scores and recording. They can contact you.',
      'The administrators of this platform can see your name, your email address, your scores and your recording.',
      'The AI gives scores to your answers. It does not use your video, your accent or your grammar. People decide whether to contact you, not the AI.',
      'We delete the recording after 90 days. Your resume, written answers and scores stay until you withdraw.',
    ],
    withdraw: 'You can change your mind at any time. Open this page again and choose "Withdraw consent". Recruiters then no longer see you here, and we delete your resume, recording, answers and scores. We keep a record of the payment. Withdrawing does not give you the money back.',
    agreement: 'I have read this. I agree to the AI interview, to the recording of my voice and camera, and that recruiters of all organizations and the administrators of this platform can see them.',
  },
  {
    version: 'open-2026-12-31',
    title: 'Before your test interview',
    intro: 'Please read this page. The interview starts only if you agree.',
    points: [
      'This is a test interview without a job. It is no application, and nobody promises you a job.',
      'The interviewer is an AI. It is a computer program, not a person.',
      'We record your voice and your camera during the interview. The recording also has the voice of the AI.',
      'The administrators of this platform can see your name, your email address, your scores and your recording. Recruiters do not see this interview.',
      'The AI gives scores to your answers. It does not use your video, your accent or your grammar.',
      'We delete the recording after 90 days. Your resume, written answers and scores stay until you withdraw.',
    ],
    withdraw: 'You can change your mind at any time. Open this page again and choose "Withdraw consent". We then delete your resume, recording, answers and scores. We keep a record of the payment. Withdrawing does not give you the money back.',
    agreement: 'I have read this. I agree to the AI interview, to the recording of my voice and camera, and that the administrators of this platform can see them.',
  },
]
export const CURRENT_OPEN_CONSENT: ConsentText = OPEN_CONSENT_TEXTS[OPEN_CONSENT_TEXTS.length - 1] ?? OPEN_CONSENT_TEXTS[0]
