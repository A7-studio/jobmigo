import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { readBody } from '../src/server/body'
import { ValidationFailedError } from '../src/server/errors'

const schema = z.object({ name: z.string().max(5) })
const post = (body: string) =>
  new Request('http://x.test', { method: 'POST', body })

describe('readBody', () => {
  it('returns the checked data and drops unknown keys', async () => {
    const data = await readBody(post('{"name":"abc","extra":1}'), schema, 100)
    expect(data).toEqual({ name: 'abc' })
  })

  it.each([
    ['not json', 'nope'],
    ['an array', '[]'],
    ['a wrong type', '{"name":3}'],
    ['a value that is too long', '{"name":"abcdefg"}'],
    ['a missing field', '{}'],
  ])('refuses %s', async (_label, body) => {
    await expect(readBody(post(body), schema, 100)).rejects.toBeInstanceOf(
      ValidationFailedError,
    )
  })

  it('refuses a body over the size limit', async () => {
    await expect(
      readBody(post('{"name":"abc"}'), schema, 5),
    ).rejects.toBeInstanceOf(ValidationFailedError)
  })
})
