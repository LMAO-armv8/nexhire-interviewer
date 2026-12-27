import type { ReactNode } from 'react'

/** The class selects the colors of the workspaces, see globals.css. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="workspace">{children}</div>
}
