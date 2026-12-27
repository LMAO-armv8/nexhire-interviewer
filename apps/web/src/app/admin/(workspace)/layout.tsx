import { type ReactNode, Suspense } from 'react'
import { Workspace } from '@/components/workspace/workspace'

/** Pages for signed-in staff. The account is loaded once and stays while moving between pages. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <Workspace><Suspense>{children}</Suspense></Workspace>
}
