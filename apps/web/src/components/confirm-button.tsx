'use client'
import { useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { messageOf } from '@/lib/api'

interface Props { label: string; ariaLabel?: string; title: string; description: string; confirm: string; onConfirm: () => Promise<unknown> }

/** A button for something that cannot be undone. It asks first. */
export function ConfirmButton({ label, ariaLabel, title, description, confirm, onConfirm }: Props) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit() {
    setPending(true)
    setError(null)
    try { await onConfirm(); setOpen(false) } catch (e) { setError(messageOf(e)) } finally { setPending(false) }
  }
  return (
    <>
      <Button variant="destructive" size="sm" aria-label={ariaLabel} onClick={() => setOpen(true)}>{label}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={title} description={description}>
          <div className="grid gap-4">
            {error && <Alert variant="destructive">{error}</Alert>}
            <SubmitButton type="button" variant="destructive" pending={pending} onClick={submit}>{confirm}</SubmitButton>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
