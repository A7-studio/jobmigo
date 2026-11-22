import type { z } from 'zod'
import { ValidationFailedError } from './errors'

/**
 * Read a JSON request body and check it against a Zod schema, in one step.
 * Too big, not JSON, not an object, or the wrong shape all give the same
 * validation error, so a caller never sees half-checked data. Keys the schema
 * does not name are dropped.
 */
export async function readBody<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
  maxBytes: number,
): Promise<z.output<TSchema>> {
  const text = await request.text()
  if (text.length > maxBytes) throw new ValidationFailedError()
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new ValidationFailedError()
  }
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw new ValidationFailedError()
  return parsed.data
}
