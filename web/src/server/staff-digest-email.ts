import { STATUS_LABELS, dueOn } from '#/lib/ai-training'
import type { Entry } from '#/lib/ai-training'
import { dueForAssessment } from '#/lib/admin-today'
import type { TodayView } from '#/lib/admin-today'
import type { Job } from '#/lib/jobs-api'
import { button, esc, heading, note, p, shell } from './emails'
import type { EmailMessage } from './mail'

/** Longest list in one section; the rest are counted. */
const MAX_ROWS = 8

type Row = { title: string; detail: string }
type Block = { title: string; rows: Row[] }

const dayName = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })

/** What to do for a platform that is due. */
const task = (e: Entry) =>
  dueForAssessment(e) ? 'Assessment deadline' : e.nextStep || 'Next step'

function blocks(view: TodayView, followUps: readonly Job[]): Block[] {
  return [
    {
      title: 'Late',
      rows: view.late.map((e) => ({
        title: e.platform,
        detail: `${task(e)} (was due ${dayName(dueOn(e)!)})`,
      })),
    },
    {
      title: 'Due today',
      rows: view.dueToday.map((e) => ({ title: e.platform, detail: task(e) })),
    },
    {
      title: 'Job follow-ups due',
      rows: followUps.map((j) => ({
        title: j.company || j.title,
        detail: `${j.title} (follow up ${j.followUpOn ? dayName(j.followUpOn) : 'now'})`,
      })),
    },
    {
      title: 'Gone quiet',
      rows: view.quiet.map((e) => ({
        title: e.platform,
        detail: STATUS_LABELS[e.status],
      })),
    },
    {
      title: 'Sign up next',
      rows: view.signUpNext.map((e) => ({
        title: e.platform,
        detail: e.tier ? `Tier ${e.tier}` : 'No tier yet',
      })),
    },
  ].filter((b) => b.rows.length > 0)
}

/** The founder's morning summary, or null when there is nothing to say. */
export function staffDigestEmail(input: {
  to: string
  view: TodayView
  followUps: readonly Job[]
  appUrl: string
}): EmailMessage | null {
  const sections = blocks(input.view, input.followUps)
  if (sections.length === 0) return null
  const due =
    input.view.late.length + input.view.dueToday.length + input.followUps.length
  const subject =
    due > 0
      ? `${due} ${due === 1 ? 'thing' : 'things'} to do today`
      : input.view.quiet.length > 0
        ? `${input.view.quiet.length} gone quiet`
        : 'Sign up to a few more platforms today'
  const link = `${input.appUrl}/admin`
  const more = (b: Block) => b.rows.length - MAX_ROWS

  const text = sections
    .map((b) =>
      [
        `${b.title} (${b.rows.length})`,
        ...b.rows.slice(0, MAX_ROWS).map((r) => `- ${r.title}: ${r.detail}`),
        ...(more(b) > 0 ? [`...and ${more(b)} more`] : []),
      ].join('\n'),
    )
    .join('\n\n')

  const html = sections
    .map(
      (b) =>
        `<h2 style="font-size:17px;font-weight:800;margin:20px 0 8px">${esc(b.title)} (${b.rows.length})</h2>` +
        b.rows
          .slice(0, MAX_ROWS)
          .map((r) =>
            p(
              `<strong>${esc(r.title)}</strong><br><span class="jm-muted" style="font-size:14px;color:#4A4944">${esc(r.detail)}</span>`,
            ),
          )
          .join('') +
        (more(b) > 0 ? note(`...and ${more(b)} more`) : ''),
    )
    .join('')

  return {
    to: input.to,
    subject,
    text: `${subject}\n\n${text}\n\nOpen Today: ${link}`,
    html: shell(
      heading(esc(subject)) + html + button(link, 'Open Today'),
      'You get this because you are on the Jobmigo staff.',
      sections.map((b) => `${b.title}: ${b.rows.length}`).join(', '),
    ),
  }
}
