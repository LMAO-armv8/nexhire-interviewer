'use client'
import type { Interview } from '@app/contracts'
import { useCallback, useEffect, useState } from 'react'
import { api, messageOf } from './api'

/** Loads one interview as soon as the account is known. */
export function useInterview(id: string, ready: boolean, onAuthError: (e: unknown) => boolean) {
  const [interview, setInterview] = useState<Interview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      setInterview(await api<Interview>('GET', `/interviews/${encodeURIComponent(id)}`))
      setError(null)
    } catch (e) { if (!onAuthError(e)) setError(messageOf(e)) }
  }, [id, onAuthError])
  useEffect(() => { if (ready) void load() }, [ready, load])
  return { interview, setInterview, error, load }
}
