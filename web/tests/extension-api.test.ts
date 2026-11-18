import { describe, expect, it, vi } from 'vitest'
import {
  FIELDS,
  filledCount,
  fromForm,
  getDetails,
  putDetails,
  toForm,
} from '#/lib/extension-api'
import type { ApplicationDetails } from '#/lib/extension-api'

const empty = Object.fromEntries(
  FIELDS.map((key) => [key, null]),
) as ApplicationDetails

describe('application details form', () => {
  it('shows empty fields as empty text and sends empty text as not given', () => {
    const form = toForm({ ...empty, city: 'Nairobi' })
    expect(form.city).toBe('Nairobi')
    expect(form.phone).toBe('')
    const sent = fromForm({ ...form, phone: '   ', country: ' Kenya ' })
    expect(sent.phone).toBeNull()
    expect(sent.country).toBe('Kenya')
    expect(sent.city).toBe('Nairobi')
  })

  it('counts what is filled in', () => {
    expect(filledCount(empty)).toBe(0)
    expect(filledCount({ ...empty, city: 'Nairobi', phone: '+254' })).toBe(2)
  })

  it('saves with PUT to the details route', async () => {
    const fetchFn = vi.fn(
      async () => new Response(JSON.stringify(empty), { status: 200 }),
    )
    const saved = await putDetails(empty, { fetchFn })
    expect(saved.ok).toBe(true)
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/profile/details',
      expect.objectContaining({ method: 'PUT' }),
    )
  })

  it('turns a refusal into a code, never a throw', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: 'validation_failed' }), {
          status: 422,
        }),
    )
    expect(await getDetails({ fetchFn })).toMatchObject({
      ok: false,
      code: 'validation_failed',
    })
  })
})
