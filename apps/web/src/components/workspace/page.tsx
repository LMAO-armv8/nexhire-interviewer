'use client'
import { ChevronRight, type LucideIcon, Search } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useEffect, useId, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export interface Crumb { label: string; href: string }

/** The first part of every page: where am I, what is this, what can I do. */
export function PageHeader({ title, description, crumbs = [], actions }: { title: string; description?: ReactNode; crumbs?: Crumb[]; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {crumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-2">
            <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
              {crumbs.map((c) => <li key={c.href} className="flex min-w-0 items-center gap-1"><Link href={c.href} className="rounded-sm break-words outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">{c.label}</Link><ChevronRight className="size-3.5 shrink-0" aria-hidden /></li>)}
              <li aria-current="page" className="min-w-0 truncate font-medium text-foreground">{title}</li>
            </ol>
          </nav>
        )}
        <h1 className="text-2xl font-semibold break-words sm:text-[1.75rem]">{title}</h1>
        {description && <div className="mt-1 max-w-3xl text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Failed({ error, retry }: { error: string; retry?: () => void }) {
  return <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}{retry && <Button variant="outline" size="sm" onClick={retry}>Try again</Button>}</Alert>
}

/** While a whole page loads, or when it cannot. */
export function PageState({ error, retry }: { error: string | null; retry: () => void }) {
  if (error) return <Failed error={error} retry={retry} />
  return <><p role="status" className="sr-only">Loading</p><Skeleton className="h-9 w-64" /><Skeleton className="h-28" /><Skeleton className="h-72" /></>
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 px-5 py-12 text-center">
      <span aria-hidden className="mb-1 grid size-11 place-items-center rounded-full bg-accent text-accent-foreground"><Icon className="size-5" /></span>
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}

export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/)
  const initials = `${words[0]?.charAt(0) ?? ''}${words.length > 1 ? words.at(-1)?.charAt(0) ?? '' : ''}`.toUpperCase()
  return <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{initials}</span>
}

/** One number. With `href` the whole card leads to the records behind it. */
export function Stat({ label, value, note, icon: Icon, href }: { label: string; value: number | string; note?: string; icon: LucideIcon; href?: string }) {
  return (
    <Card className={cn('relative p-5', href && 'transition-colors hover:border-primary/40')}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{href ? <Link href={href} className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring">{label}</Link> : label}</p>
        <Icon className="size-4.5 shrink-0 text-primary" aria-hidden />
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight">{typeof value === 'number' ? value.toLocaleString('en-IN') : value}</p>
      {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
    </Card>
  )
}

/** Searches by itself shortly after the last key. */
export function SearchBox({ label, value, maxLength = 254, onChange }: { label: string; value: string; maxLength?: number; onChange: (value: string) => void }) {
  const id = useId()
  const [typed, setTyped] = useState(value)
  // The address can change without typing, for example with "Clear".
  const [shown, setShown] = useState(value)
  if (value !== shown) { setShown(value); if (value !== typed.trim()) setTyped(value) }
  useEffect(() => {
    if (typed.trim() === value) return
    const timer = setTimeout(() => onChange(typed.trim()), 400)
    return () => clearTimeout(timer)
  }, [typed, value, onChange])
  return (
    <div className="relative min-w-0 flex-1 basis-64">
      <label htmlFor={id} className="sr-only">{label}</label>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input id={id} type="search" maxLength={maxLength} placeholder={label} value={typed} onChange={(e) => setTyped(e.target.value)} className="h-10 w-full rounded-md border border-input/60 bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40" />
    </div>
  )
}

export function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: [value: string, name: string][]; onChange: (value: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 max-w-full min-w-0 cursor-pointer rounded-md border border-input/60 bg-card px-3 text-sm font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40">
      {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
    </select>
  )
}

/** Buttons of which one is chosen, each with its number. */
export function Tabs({ label, value, options, onChange }: { label: string; value: string; options: { value: string; name: string; count?: number }[]; onChange: (value: string) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto border-b px-3 sm:px-4">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} aria-label={o.count === undefined ? undefined : `${o.name} (${o.count})`} onClick={() => onChange(o.value)} className={cn(
          'flex h-12 shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          o.value === value ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
        )}>
          {o.name}{o.count !== undefined && <span className={cn('rounded-full px-2 py-0.5 text-xs', o.value === value ? 'bg-accent text-accent-foreground' : 'bg-muted')}>{o.count}</span>}
        </button>
      ))}
    </div>
  )
}
