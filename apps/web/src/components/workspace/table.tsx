import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** `wide`: only shown when there is room. Such a value is also on the detail page. */
export interface Column { name: string; wide?: boolean; right?: boolean; hidden?: boolean }

const pad = 'px-4 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6'

/** A table that scrolls sideways inside its card when it has to. */
export function DataTable({ label, columns, children }: { label: string; columns: Column[]; children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-muted-foreground">
            {columns.map((c) => <th key={c.name} scope="col" className={cn(pad, 'py-3 text-xs font-semibold whitespace-nowrap', c.wide && 'hidden xl:table-cell', c.right && 'text-right')}>{c.hidden ? <span className="sr-only">{c.name}</span> : c.name}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  )
}
export const Row = ({ children }: { children: ReactNode }) => <tr className="transition-colors hover:bg-muted/40">{children}</tr>
export const Cell = ({ wide, right, nowrap, className, children }: { wide?: boolean; right?: boolean; nowrap?: boolean; className?: string; children?: ReactNode }) =>
  <td className={cn(pad, 'py-3.5', wide && 'hidden xl:table-cell', right && 'text-right', nowrap && 'whitespace-nowrap', className)}>{children}</td>
export const None = ({ children = 'None' }: { children?: string }) => <span className="text-muted-foreground">{children}</span>

export const TableLoading = () => <div className="grid gap-3 p-5 sm:p-6">{[0, 1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-12" />)}</div>

export function Pages({ label, page, total, pageSize, onChange }: { label: string; page: number; total: number; pageSize: number; onChange: (page: number) => void }) {
  if (total === 0) return null
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3.5 text-sm sm:px-6">
      <p className="text-muted-foreground">{Math.min((page - 1) * pageSize + 1, total)} to {Math.min(page * pageSize, total)} of {total.toLocaleString('en-IN')}</p>
      {pages > 1 && (
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</Button>
          <span>Page {page} of {pages}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</Button>
        </div>
      )}
    </nav>
  )
}
