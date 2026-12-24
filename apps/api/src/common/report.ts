import { Logger } from '@nestjs/common'
import type { Report } from './actor.js'

/** Writes to the server log. */
export function reportTo(context: string): Report {
  const logger = new Logger(context)
  return (message, error) => logger.error(`${message}: ${error instanceof Error ? error.message : 'unknown error'}`)
}
