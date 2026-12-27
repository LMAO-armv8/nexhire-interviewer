'use client'
import { useSearchParams } from 'next/navigation'
import { useCallback, useMemo } from 'react'

/**
 * Filters of a list, kept in the address, so that going back from a detail page finds the same list.
 * Values that are not in the address have their default. Every change goes back to page 1.
 */
export function useFilters<T extends Record<string, string>>(defaults: T) {
  const params = useSearchParams()
  const key = JSON.stringify(defaults)
  const values = useMemo(() => {
    const all = { page: '1', ...(JSON.parse(key) as T) }
    return Object.fromEntries(Object.entries(all).map(([name, value]) => [name, params.get(name) ?? value])) as T & { page: string }
  }, [params, key])
  const set = useCallback((change: Partial<T & { page: string }>) => {
    const all: Record<string, string> = { page: '1', ...(JSON.parse(key) as T) }
    const next = new URLSearchParams(window.location.search)
    for (const [name, value] of Object.entries({ page: '1', ...change } as Record<string, string>)) if (value === all[name]) next.delete(name); else next.set(name, value)
    // Without asking the server for the page again.
    window.history.replaceState(null, '', `${window.location.pathname}${next.size > 0 ? `?${next}` : ''}`)
  }, [key])
  return { values, set, query: new URLSearchParams(values).toString() }
}
