'use client'
import type { SessionUser } from '@app/contracts'
import { CircleCheck, LogOut, Menu, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { messageOf } from '@/lib/api'
import { BRAND } from '@/lib/brand'
import { useAccount } from '@/lib/use-account'
import { cn } from '@/lib/utils'
import { isCurrent, NAVIGATION, type StaffRole } from './navigation'
import { Avatar } from './page'

export interface Staff extends SessionUser { role: StaffRole; organizations: { id: string; name: string; organizationRole: string }[] }
interface Shared {
  account: Staff
  /** Goes to the login page when the session is over. */
  onAuthError: (e: unknown) => boolean
  /** Shows a short message that something worked. */
  notify: (message: string) => void
}
const Context = createContext<Shared | null>(null)

export function useWorkspace(): Shared {
  const shared = useContext(Context)
  if (!shared) throw new Error('This component belongs inside the workspace')
  return shared
}

const AREA: Record<StaffRole, string> = { RECRUITER: 'Recruiter', PLATFORM_ADMIN: 'Platform admin' }

export function Workspace({ children }: { children: ReactNode }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<Staff>('admin')
  const [messages, setMessages] = useState<{ id: number; text: string }[]>([])
  const last = useRef(0)
  const close = useCallback((id: number) => setMessages((all) => all.filter((m) => m.id !== id)), [])
  const notify = useCallback((text: string) => {
    const id = ++last.current
    setMessages((all) => [...all.slice(-2), { id, text }])
    setTimeout(() => close(id), 6000)
  }, [close])

  if (!account) return <Loading error={error} retry={retry} />
  return (
    <Context value={{ account, onAuthError, notify }}>
      <a href="#content" className="sr-only z-50 rounded-md bg-card px-4 py-2 font-semibold text-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to the content</a>
      <Sidebar account={account} onSignOut={signOut} className="fixed inset-y-0 left-0 hidden w-64 border-r lg:flex" />
      <div className="lg:pl-64">
        <MobileBar account={account} onSignOut={signOut} />
        <main id="content" tabIndex={-1} className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 grid justify-items-end gap-2 sm:left-auto sm:w-96">
        {messages.map((m) => (
          <div key={m.id} className="pointer-events-auto flex w-full animate-in items-start gap-3 rounded-lg border bg-card p-4 text-sm shadow-lg fade-in-0 slide-in-from-bottom-2">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden />
            <p className="min-w-0 flex-1 font-medium break-words">{m.text}</p>
            <button type="button" onClick={() => close(m.id)} aria-label="Hide this message" className="cursor-pointer rounded-md p-0.5 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /></button>
          </div>
        ))}
      </div>
    </Context>
  )
}

/** Shows a page only to its role. This is for the eye: the API refuses the other role itself. */
export function Only({ role, children }: { role: StaffRole; children: ReactNode }) {
  const { account } = useWorkspace()
  const router = useRouter()
  const allowed = account.role === role
  useEffect(() => { if (!allowed) router.replace('/admin/login?reason=portal') }, [allowed, router])
  return allowed ? children : null
}

type SideProps = { account: Staff; onSignOut: () => Promise<void>; onNavigate?: () => void; className?: string }

/** White for recruiters, dark for platform admins, so nobody mistakes one for the other. */
function Sidebar({ account, onSignOut, onNavigate, className }: SideProps) {
  const path = usePathname()
  const dark = account.role === 'PLATFORM_ADMIN'
  const quiet = dark ? 'text-panel-muted' : 'text-muted-foreground'
  return (
    <div className={cn('flex flex-col', dark ? 'border-transparent bg-panel text-panel-foreground' : 'bg-card', className)}>
      <div className="flex h-16 shrink-0 items-center gap-3 px-5">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-white">{BRAND.charAt(0)}</span>
        <div className="min-w-0 leading-tight"><p className="truncate font-semibold">{BRAND}</p><p className={cn('text-xs', quiet)}>{AREA[account.role]}</p></div>
      </div>
      <nav aria-label="Main" className="grid flex-1 content-start gap-5 overflow-y-auto px-3 py-4">
        {NAVIGATION[account.role].map((group) => (
          <div key={group.title}>
            <p className={cn('px-3 pb-1.5 text-xs font-semibold', quiet)}>{group.title}</p>
            <ul className="grid gap-0.5">
              {group.items.map((item) => {
                const current = isCurrent(item, path)
                return (
                  <li key={item.href}>
                    <Link href={item.href} onClick={onNavigate} aria-current={current ? 'page' : undefined} className={cn(
                      'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      dark ? (current ? 'bg-white/12 text-white' : 'text-panel-muted hover:bg-white/6 hover:text-white') : current ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}>
                      <item.icon className="size-4.5 shrink-0" aria-hidden />{item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className={cn('grid gap-3 border-t p-4', dark && 'border-white/10')}>
        <div className="flex items-center gap-3">
          <Avatar name={account.fullName} />
          <div className="min-w-0 text-sm leading-snug">
            <p className="truncate font-semibold">{account.fullName}</p>
            <p className={cn('truncate text-xs', quiet)}>{account.organizations.length > 0 ? account.organizations.map((o) => o.name).join(', ') : account.email}</p>
          </div>
        </div>
        <SignOut onSignOut={onSignOut} dark={dark} />
      </div>
    </div>
  )
}

function SignOut({ onSignOut, dark }: { onSignOut: () => Promise<void>; dark: boolean }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function signOut() {
    setPending(true)
    setError(null)
    try { await onSignOut() } catch (e) { setError(messageOf(e)); setPending(false) }
  }
  return (
    <>
      {error && <Alert variant="destructive">{error}</Alert>}
      <SubmitButton type="button" variant="outline" size="sm" pending={pending} onClick={signOut} className={cn(dark && 'border-white/20 bg-transparent text-panel-foreground hover:bg-white/10')}><LogOut aria-hidden />Sign out</SubmitButton>
    </>
  )
}

function MobileBar(props: SideProps) {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card px-4 lg:hidden">
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Trigger asChild><Button variant="ghost" size="icon" aria-label="Open the menu"><Menu /></Button></DialogPrimitive.Trigger>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-foreground/40 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-left">
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            <Sidebar {...props} onNavigate={() => setOpen(false)} className="h-full" />
            <DialogPrimitive.Close aria-label="Close the menu" className={cn('absolute top-4 right-3 cursor-pointer rounded-md p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring', props.account.role === 'PLATFORM_ADMIN' ? 'text-panel-foreground' : 'text-muted-foreground')}><X className="size-5" /></DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
      <p className="truncate font-semibold">{BRAND}</p>
      <p className="ml-auto text-sm whitespace-nowrap text-muted-foreground">{AREA[props.account.role]}</p>
    </header>
  )
}

function Loading({ error, retry }: { error: string | null; retry: () => void }) {
  if (error) return <main className="mx-auto max-w-xl px-5 py-16"><Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={retry}>Try again</Button></Alert></main>
  return (
    <main className="lg:pl-64">
      <div aria-hidden className="fixed inset-y-0 left-0 hidden w-64 border-r bg-card lg:block" />
      <p role="status" className="sr-only">Loading your account</p>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:px-8"><Skeleton className="h-9 w-64" /><Skeleton className="h-28" /><Skeleton className="h-72" /></div>
    </main>
  )
}
