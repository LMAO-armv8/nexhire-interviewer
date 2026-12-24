'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, messageOf } from './api'

/** Loads data from the API as soon as the account is known, and again when the path changes. */
export function useLoad<T>(path: string, ready: boolean, onAuthError: (e: unknown) => boolean) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  const load = useCallback(async () => {
    const request = ++latest.current
    try {
      const next = await api<T>('GET', path)
      // An older, slower answer must not replace a newer one.
      if (request !== latest.current) return
      setData(next)
      setError(null)
    } catch (e) { if (request === latest.current && !onAuthError(e)) setError(messageOf(e)) }
  }, [path, onAuthError])
  useEffect(() => { if (ready) void load() }, [ready, load])
  return { data, setData, error, load }
}
