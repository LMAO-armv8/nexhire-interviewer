const KEY = 'apply-to-job'

/** Remembers the job while a visitor registers. The email link can open in another tab, so this is not session storage. */
export function rememberJob(id: string): void {
  localStorage.setItem(KEY, id)
}

/** Where to go after a candidate signs in. Only a job of ours, never an address. */
export function afterSignIn(): string {
  const id = localStorage.getItem(KEY)
  localStorage.removeItem(KEY)
  return id && /^[0-9a-f-]{36}$/.test(id) ? `/jobs/${id}` : '/candidate/dashboard'
}
