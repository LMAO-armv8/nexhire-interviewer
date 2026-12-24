import type { Report } from '../common/actor.js'
import { AppError } from '../common/errors.js'

/** Writes the names of the missing settings to the server log. The client only learns that something is not set up. */
export function missingSettings(report: Report, code: string, message: string, settings: Record<string, string | undefined>): AppError {
  report(message, new Error(`missing ${Object.keys(settings).filter((name) => settings[name] === undefined).join(', ')}`))
  return new AppError(503, code, message)
}
