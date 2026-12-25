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
]

export const CURRENT_CONSENT: ConsentText = CONSENT_TEXTS[CONSENT_TEXTS.length - 1] ?? CONSENT_TEXTS[0]
