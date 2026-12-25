'use client'
import { useState } from 'react'
import { messageOf } from './api'

/** Runs one request at a time and keeps its error. */
export function useAction(onAuthError: (e: unknown) => boolean) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(work: () => Promise<void>) {
    setPending(true)
    setError(null)
    try { await work() } catch (e) { if (!onAuthError(e)) setError(messageOf(e)) } finally { setPending(false) }
  }
  return { pending, error, run }
}
