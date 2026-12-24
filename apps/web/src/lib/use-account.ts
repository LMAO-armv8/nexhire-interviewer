'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, messageOf } from './api'

export type Portal = 'candidate' | 'admin'

/**
 * Loads the signed-in account for a protected page, or goes to the login page.
 * This only decides what to show. The API authorizes every request itself.
 */
export function useAccount<T>(portal: Portal) {
  const router = useRouter()
  const [account, setAccount] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const onAuthError = useCallback((e: unknown): boolean => {
    if (!(e instanceof ApiError)) return false
    const reason = e.status === 401 ? 'expired' : e.code === 'ACCOUNT_DISABLED' ? 'disabled' : e.code === 'FORBIDDEN' ? 'portal' : null
    if (reason) router.replace(`/${portal}/login?reason=${reason}`)
    return reason !== null
  }, [portal, router])

  useEffect(() => {
    let current = true
    api<T>('GET', `/${portal}/profile`).then(
      (data) => { if (current) { setError(null); setAccount(data) } },
      (e: unknown) => { if (current && !onAuthError(e)) setError(messageOf(e)) },
    )
    return () => { current = false }
  }, [portal, attempt, onAuthError])

  const signOut = useCallback(async () => {
    await api('POST', `/auth/${portal}/logout`)
    // A full load drops any account data still held in memory.
    window.location.assign(`/${portal}/login`)
  }, [portal])

  return { account, setAccount, error, retry: () => setAttempt((n) => n + 1), signOut, onAuthError }
}
