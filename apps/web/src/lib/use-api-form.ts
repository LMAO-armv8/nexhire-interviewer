'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { type DefaultValues, type FieldValues, type Path, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { ApiError, messageOf } from './api'

/** A validated form that shows API field errors next to the matching input. */
export function useApiForm<T extends FieldValues>(schema: z.ZodType<T, T>, defaultValues: DefaultValues<T>, submit: (values: T) => Promise<void>) {
  const form = useForm<T>({ resolver: zodResolver(schema), defaultValues, mode: 'onTouched' })
  const [error, setError] = useState<{ message: string; code?: string } | null>(null)

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    try {
      await submit(values)
    } catch (e) {
      const known = e instanceof ApiError ? Object.entries(e.fields).filter(([name]) => name in values) : []
      known.forEach(([name, message], i) => form.setError(name as Path<T>, { message }, { shouldFocus: i === 0 }))
      if (known.length === 0) setError({ message: messageOf(e), code: e instanceof ApiError ? e.code : undefined })
    }
  })
  return { form, error, onSubmit, pending: form.formState.isSubmitting }
}
