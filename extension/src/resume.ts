import { attachFile } from './adapters/greenhouse'
import type { Resume, Send } from './messages'
import type { ResumeOutcome } from './types'

/** base64 to a file the page can take, the way a chosen file would arrive. */
export function toFile(data: string, filename: string, type: string): File {
  const raw = atob(data)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return new File([bytes], filename, { type })
}

/**
 * Attach the CV Jobmigo made for this job, when the form has a resume box and the person
 * saved the job. Everything else is a plain outcome the panel explains; nothing throws.
 */
export async function attachResume(
  doc: Document,
  pageUrl: string,
  send: Send,
): Promise<ResumeOutcome> {
  if (!doc.querySelector('form input[type="file"]#resume')) {
    return { status: 'no_box' }
  }
  const reply = await send<Resume>({ type: 'resume', url: pageUrl })
  if (!reply.ok) {
    if (reply.code === 'plan_required') return { status: 'needs_pass' }
    if (reply.code === 'needs_fixing') return { status: 'needs_fixing' }
    return { status: 'failed' }
  }
  const { data } = reply
  if (!data.matched) return { status: 'not_saved' }
  if (!data.hasCv || !data.file) return { status: 'no_cv' }
  try {
    const file = toFile(
      data.file.data,
      data.file.filename,
      data.file.contentType,
    )
    if (!attachFile(doc, 'resume', file)) return { status: 'no_box' }
    return {
      status: 'attached',
      filename: file.name,
      company: data.company ?? null,
    }
  } catch {
    return { status: 'failed' }
  }
}
