'use client'
import { useEffect, useState } from 'react'

/** Reads the one-time token from an email link and removes it from the address bar. */
export function useLinkToken(): string | null | undefined {
  const [token, setToken] = useState<string | null>()
  useEffect(() => {
    const found = new URLSearchParams(window.location.search).get('token_hash')
    // Strict Mode runs effects twice; keep the first value.
    setToken((prev) => prev ?? found)
    if (found) window.history.replaceState(null, '', window.location.pathname)
  }, [])
  return token
}
