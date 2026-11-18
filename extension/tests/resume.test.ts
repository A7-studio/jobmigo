import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { attachResume, toFile } from '../src/resume'
import type { Reply, Resume, Send } from '../src/messages'

const html = readFileSync(
  join(__dirname, 'fixtures/greenhouse-job-boards.html'),
  'utf8',
)
const PAGE = 'https://job-boards.eu.greenhouse.io/acme/jobs/1'
const PDF = btoa('%PDF-1.4 test')

const sendOf = (reply: Reply<Resume>) =>
  vi.fn(async () => reply) as unknown as Send & ReturnType<typeof vi.fn>

beforeEach(() => {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  document.body.innerHTML = parsed.body.innerHTML
})

describe('attaching the resume', () => {
  it('turns base64 into a real file', async () => {
    const file = toFile(PDF, 'cv.pdf', 'application/pdf')
    expect(file.type).toBe('application/pdf')
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(file)
    })
    expect(text).toBe('%PDF-1.4 test')
  })

  it('attaches the CV made for the saved job', async () => {
    const send = sendOf({
      ok: true,
      data: {
        matched: true,
        hasCv: true,
        company: 'Acme',
        file: {
          filename: 'Sam - CV - Acme.pdf',
          contentType: 'application/pdf',
          data: PDF,
        },
      },
    })
    const outcome = await attachResume(document, PAGE, send)
    expect(outcome).toEqual({
      status: 'attached',
      filename: 'Sam - CV - Acme.pdf',
      company: 'Acme',
    })
    const files = (document.getElementById('resume') as HTMLInputElement).files
    expect(files?.[0]?.name).toBe('Sam - CV - Acme.pdf')
    expect(send).toHaveBeenCalledWith({ type: 'resume', url: PAGE })
  })

  it.each([
    [{ ok: true, data: { matched: false } }, 'not_saved'],
    [{ ok: true, data: { matched: true, hasCv: false } }, 'no_cv'],
    [{ ok: false, code: 'plan_required' }, 'needs_pass'],
    [{ ok: false, code: 'needs_fixing' }, 'needs_fixing'],
    [{ ok: false, code: 'network' }, 'failed'],
  ] as [Reply<Resume>, string][])(
    'explains %j as %s and attaches nothing',
    async (reply, status) => {
      const outcome = await attachResume(document, PAGE, sendOf(reply))
      expect(outcome.status).toBe(status)
      expect(
        (document.getElementById('resume') as HTMLInputElement).files?.length ??
          0,
      ).toBe(0)
    },
  )

  it('does not even ask the server when the form has no resume box', async () => {
    document.body.innerHTML = ''
    const send = sendOf({ ok: true, data: { matched: false } })
    expect(await attachResume(document, PAGE, send)).toEqual({
      status: 'no_box',
    })
    expect(send).not.toHaveBeenCalled()
  })

  it('reports a corrupt file as failed rather than throwing', async () => {
    const send = sendOf({
      ok: true,
      data: {
        matched: true,
        hasCv: true,
        file: {
          filename: 'x.pdf',
          contentType: 'application/pdf',
          data: '***not base64***',
        },
      },
    })
    expect((await attachResume(document, PAGE, send)).status).toBe('failed')
  })
})
