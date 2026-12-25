'use client'
import { type ReactNode, type SubmitEvent, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { Label } from '@/components/ui/label'
import { messageOf } from '@/lib/api'
import { ACCEPTED, resumeProblem } from '@/lib/apply'

/** `children` say what happens with the file. */
export function ResumeForm({ submit, onFile, children }: { submit: string; onFile: (file: File) => Promise<void>; children: ReactNode }) {
  const [file, setFile] = useState<File>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function onSubmit(event: SubmitEvent) {
    event.preventDefault()
    const problem = resumeProblem(file)
    setError(problem)
    if (problem || !file) return
    setPending(true)
    try { await onFile(file) } catch (e) { setError(messageOf(e)) } finally { setPending(false) }
  }
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <div className="grid gap-2 leading-relaxed">{children}</div>
      <div className="grid gap-1.5">
        <Label htmlFor="resume">Your resume</Label>
        <input
          id="resume" type="file" accept=".pdf,.docx" aria-invalid={!!error} aria-describedby={error ? 'resume-e resume-m' : 'resume-m'}
          onChange={(e) => { setFile(e.target.files?.[0]); setError(null) }}
          className="w-full min-w-0 cursor-pointer rounded-md border border-input bg-card text-sm outline-none file:mr-4 file:h-11 file:cursor-pointer file:border-0 file:bg-muted file:px-4 file:font-semibold focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
        />
        <p id="resume-m" className="text-sm text-muted-foreground">{ACCEPTED}</p>
        {error && <p id="resume-e" role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <SubmitButton pending={pending} className="justify-self-start">{submit}</SubmitButton>
    </form>
  )
}
