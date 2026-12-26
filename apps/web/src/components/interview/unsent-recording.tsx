'use client'
import { useEffect, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { unsent } from '@/lib/recording/local-copy'
import { sendUnsent } from '@/lib/recording/segment'

/** Sends the rest of a recording that an earlier page could not, and says so while it lasts. */
export function UnsentRecording() {
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void (async () => {
      if ((await unsent()).length === 0) return
      // Quick when another tab is still recording or somebody else is signed in, then nothing is shown.
      const timer = window.setTimeout(() => { setBusy(true) }, 500)
      await sendUnsent().catch(() => undefined)
      window.clearTimeout(timer)
      setBusy(false)
    })()
  }, [])
  return busy && <Alert>We are still saving the recording of your interview. Please keep this page open until this message is gone.</Alert>
}
