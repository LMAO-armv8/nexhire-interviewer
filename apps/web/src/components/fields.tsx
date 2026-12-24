'use client'
import { Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { type ComponentProps, useId, useState } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type FieldProps = { label: string; hint?: string; error?: string; registration: UseFormRegisterReturn } & Omit<ComponentProps<'input'>, 'name' | 'ref' | 'onChange' | 'onBlur'>

function Messages({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  if (error) return <p id={id} role="alert" className="text-sm text-destructive">{error}</p>
  return hint ? <p id={id} className="text-sm text-muted-foreground">{hint}</p> : null
}

export function TextField({ label, hint, error, registration, ...input }: FieldProps) {
  const id = useId()
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-m` : undefined} {...registration} {...input} />
      <Messages id={`${id}-m`} hint={hint} error={error} />
    </div>
  )
}

export function PasswordField({ label, hint, error, registration, ...input }: FieldProps) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input id={id} type={visible ? 'text' : 'password'} className="pr-12" aria-invalid={!!error} aria-describedby={error || hint ? `${id}-m` : undefined} {...registration} {...input} />
        <Button type="button" variant="ghost" size="icon" className="absolute top-1 right-1 text-muted-foreground" onClick={() => setVisible((v) => !v)} aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}>
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
      <Messages id={`${id}-m`} hint={hint} error={error} />
    </div>
  )
}

export function SubmitButton({ pending, children, ...props }: { pending: boolean } & ComponentProps<typeof Button>) {
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} {...props}>
      {pending && <LoaderCircle className="animate-spin" />}
      {children}
    </Button>
  )
}
