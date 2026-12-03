import type { EmailMessage } from './mail'
import { button, esc, heading, note, p, shell } from './emails'

const first = (name: string | null) =>
  (name ?? '').trim().split(/\s+/)[0] || 'there'

/** Lines every switch-off-able email ends with, and the one-click headers mail apps use. */
function optOut(unsubscribeUrl: string, what: string) {
  return {
    text: `\n\nYou get this because you have a Jobmigo account. Stop ${what}: ${unsubscribeUrl}`,
    footer: `You get this because you have a Jobmigo account. <a href="${esc(unsubscribeUrl)}" style="color:#6B6A64;text-decoration:underline">Stop ${esc(what)}</a>.`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  }
}

export function welcomeEmail(input: {
  to: string
  name: string | null
  appUrl: string
}): EmailMessage {
  const name = first(input.name)
  const steps = [
    'Upload your CV. Migo reads it into a profile you check.',
    'Say what you are looking for. We search job sites for you every morning.',
    'Check your fit for any job, then get a CV and letter made for it.',
  ]
  return {
    to: input.to,
    subject: 'Welcome to Jobmigo',
    text: `Hi ${name},\n\nWelcome to Jobmigo. Three steps to your first match:\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nStart here: ${input.appUrl}/today`,
    html: shell(
      heading(`Welcome, ${esc(name)}`) +
        p(
          'Jobmigo finds jobs that fit you, checks your fit, and makes a CV and letter for each one. Three steps to your first match:',
        ) +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${steps
          .map(
            (s, i) =>
              `<tr><td valign="top" width="40" style="padding:0 0 14px"><div style="width:28px;height:28px;line-height:28px;border-radius:14px;background:#FBEBE4;color:#B04A27;font-weight:800;text-align:center;font-size:14px">${i + 1}</div></td><td valign="top" style="padding:3px 0 14px;font-size:16px;line-height:1.5">${esc(s)}</td></tr>`,
          )
          .join('')}</table>` +
        button(`${input.appUrl}/today`, 'Get started'),
      'You get this once, because you made a Jobmigo account.',
      'Three steps to your first match.',
    ),
  }
}

export type DigestJob = {
  title: string
  company: string
  score?: number
  location?: string | null
  salary?: string | null
  postedAt?: string | null
  reason?: string | null
}

/** "today", "yesterday" or "3 days ago"; empty when the date is missing or bad. */
function posted(at: string | null | undefined, now: Date): string {
  const time = at ? new Date(at).getTime() : NaN
  if (Number.isNaN(time)) return ''
  const days = Math.max(0, Math.floor((now.getTime() - time) / 86_400_000))
  if (days === 0) return 'Posted today'
  return days === 1 ? 'Posted yesterday' : `Posted ${days} days ago`
}

const facts = (m: DigestJob, now: Date) =>
  [m.location, m.salary, posted(m.postedAt, now)].filter((f): f is string =>
    Boolean(f && f.trim()),
  )

export function digestEmail(input: {
  to: string
  name: string | null
  count: number
  top: DigestJob[]
  appUrl: string
  unsubscribeUrl: string
  now?: Date
}): EmailMessage {
  const name = first(input.name)
  const now = input.now ?? new Date()
  const jobs = input.count === 1 ? '1 new job' : `${input.count} new jobs`
  const out = optOut(input.unsubscribeUrl, 'the daily jobs email')
  const link = `${input.appUrl}/today`
  const more = input.count - input.top.length
  const lines = input.top.map((m) => {
    const detail = [
      m.score === undefined ? '' : `${m.score}% fit`,
      ...facts(m, now),
    ].filter(Boolean)
    return `- ${m.title} at ${m.company}${detail.length ? ` (${detail.join(', ')})` : ''}`
  })
  const card = (m: DigestJob) => {
    const meta = facts(m, now)
      .map((f) => esc(f))
      .join(' &nbsp;&middot;&nbsp; ')
    const badge =
      m.score === undefined
        ? ''
        : `<span style="display:inline-block;background:#E7F3EA;color:#1F6B3A;font-size:12px;font-weight:700;border-radius:999px;padding:3px 10px;margin-bottom:8px">${m.score}% fit</span><br>`
    const why = m.reason
      ? `<div class="jm-muted" style="font-size:13px;line-height:1.5;color:#6B6A64;margin-top:8px">${esc(m.reason.slice(0, 110))}</div>`
      : ''
    return `<tr><td class="jm-box" style="background:#FAF9F5;border:1px solid #E8E5DB;border-radius:12px;padding:16px">${badge}<a href="${esc(link)}" style="color:inherit;text-decoration:none"><div style="font-size:17px;font-weight:700;line-height:1.3">${esc(m.title)}</div></a><div class="jm-muted" style="font-size:14px;color:#4A4944;margin-top:2px">${esc(m.company)}</div>${meta ? `<div class="jm-muted" style="font-size:13px;color:#6B6A64;margin-top:6px">${meta}</div>` : ''}${why}<div style="margin-top:12px"><a href="${esc(link)}" style="color:#B04A27;font-size:14px;font-weight:700;text-decoration:none">View job &rarr;</a></div></td></tr><tr><td style="height:12px;line-height:12px;font-size:12px">&nbsp;</td></tr>`
  }
  return {
    to: input.to,
    subject: `${jobs} for you today`,
    headers: out.headers,
    text: `Hi ${name},\n\nToday's search found ${jobs} that fit you. The best:\n\n${lines.join('\n')}${more > 0 ? `\n\n...and ${more} more.` : ''}\n\nSee them all: ${link}${out.text}`,
    html: shell(
      heading(`${esc(jobs)} for you today`) +
        p(
          `Hi ${esc(name)}, today's search found ${esc(jobs)} that fit you. The best:`,
        ) +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${input.top.map(card).join('')}</table>` +
        (more > 0
          ? p(
              `<span class="jm-muted" style="color:#4A4944">...and ${more} more waiting for you.</span>`,
            )
          : '') +
        button(
          link,
          more > 0 ? `See all ${input.count} jobs` : 'See your jobs',
        ) +
        note('Jobs are matched to your profile every morning.'),
      out.footer,
      lines[0]?.replace(/^- /, '') ?? jobs,
    ),
  }
}

export function passEndingEmail(input: {
  to: string
  name: string | null
  until: Date
  timezone: string
  appUrl: string
}): EmailMessage {
  const name = first(input.name)
  const when = input.until.toLocaleString('en-GB', {
    timeZone: input.timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  })
  const body = `Your Jobmigo pass ends on ${when}. Nothing you made is deleted when it ends, and nothing renews by itself. If you are still searching, you can buy another pass.`
  return {
    to: input.to,
    subject: 'Your Jobmigo pass ends soon',
    text: `Hi ${name},\n\n${body}\n\nSee the passes: ${input.appUrl}/billing`,
    html: shell(
      p(`Hi ${esc(name)},`) +
        p(esc(body)) +
        button(`${input.appUrl}/billing`, 'See the passes'),
      'You get this once per pass, because it is about to end.',
    ),
  }
}

export function winBackEmail(input: {
  to: string
  name: string | null
  appUrl: string
  unsubscribeUrl: string
}): EmailMessage {
  const name = first(input.name)
  const out = optOut(input.unsubscribeUrl, 'tips and news')
  const body =
    'Your pass ended last week. Your profile, CVs and saved jobs are all still there. When you are ready for more fit checks and tailored CVs, a new pass picks up where you left off.'
  return {
    to: input.to,
    subject: 'Still searching? Your jobs are waiting',
    headers: out.headers,
    text: `Hi ${name},\n\n${body}\n\nOpen Jobmigo: ${input.appUrl}/today${out.text}`,
    html: shell(
      p(`Hi ${esc(name)},`) +
        p(esc(body)) +
        button(`${input.appUrl}/today`, 'Open Jobmigo'),
      out.footer,
    ),
  }
}

/** Sent to the person whose invite link someone used, once that friend buys a pass. */
export function referralRewardEmail(input: {
  to: string
  name: string | null
  days: number
  appUrl: string
}): EmailMessage {
  const name = first(input.name)
  const line = `Someone you invited bought their first Jobmigo pass, so we added ${input.days} days to yours. Thank you for sharing Jobmigo.`
  return {
    to: input.to,
    subject: `${input.days} days added to your pass`,
    text: `Hi ${name},\n\n${line}\n\nSee your plan: ${input.appUrl}/billing`,
    html: shell(
      p(`Hi ${esc(name)},`) +
        p(esc(line)) +
        button(`${input.appUrl}/billing`, 'See your plan'),
      'You get this because someone joined Jobmigo from your invite link.',
    ),
  }
}
