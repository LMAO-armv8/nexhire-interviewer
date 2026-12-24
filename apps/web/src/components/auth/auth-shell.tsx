import Link from 'next/link'
import type { ReactNode } from 'react'
import { BRAND } from '@/lib/brand'
import type { Portal } from '@/lib/use-account'

const PANEL: Record<Portal, { heading: string; body: string }> = {
  candidate: { heading: 'Interview on your schedule.', body: 'Your account keeps your profile and interview invitations in one place.' },
  admin: { heading: 'Hiring team workspace.', body: 'Accounts are created by a platform administrator. If you need access, ask yours for an invitation.' },
}

export function AuthShell({ portal, title, intro, children, footer }: { portal: Portal; title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <Link href={`/${portal}/login`} className="self-start rounded-md font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">{BRAND}</Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-semibold">{title}</h1>
          {intro && <p className="mt-2 leading-relaxed text-muted-foreground">{intro}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 border-t pt-5 text-sm text-muted-foreground">{footer}</div>}
        </div>
      </main>
      <aside className="hidden flex-col justify-end bg-panel p-12 text-panel-foreground lg:flex">
        <p className="text-4xl leading-tight font-semibold tracking-tight text-balance">{PANEL[portal].heading}</p>
        <p className="mt-4 max-w-sm leading-relaxed text-panel-muted">{PANEL[portal].body}</p>
      </aside>
    </div>
  )
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="rounded-sm font-medium text-primary underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-ring">{children}</Link>
}
