import type { EmailMessage } from './mail'
import { button, esc, p, shell } from './emails'

const first = (name: string | null) =>
  (name ?? '').trim().split(/\s+/)[0] || 'there'

/** Lines every switch-off-able email ends with, and the one-click headers mail apps use. */
function optOut(unsubscribeUrl: string, what: string) {
  return {
    text: `\n\nYou get this because you have a Jobmigo account. Stop ${what}: ${unsubscribeUrl}`,
    footer: `You get this because you have a Jobmigo account. <a href="${esc(unsubscribeUrl)}" style="color:#5E5D59">Stop ${esc(what)}</a>.`,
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
      p(`Hi ${esc(name)},`) +
        p('Welcome to Jobmigo. Three steps to your first match:') +
        `<ol style="font-size:16px;line-height:1.6;padding-left:20px">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` +
        button(`${input.appUrl}/today`, 'Get started'),
      'You get this once, because you made a Jobmigo account.',
    ),
  }
}

export function digestEmail(input: {
  to: string
  name: string | null
  count: number
  top: { title: string; company: string }[]
  appUrl: string
  unsubscribeUrl: string
}): EmailMessage {
  const name = first(input.name)
  const jobs = input.count === 1 ? '1 new job' : `${input.count} new jobs`
  const out = optOut(input.unsubscribeUrl, 'the daily jobs email')
  const list = input.top.map((m) => `${m.title} at ${m.company}`)
  return {
    to: input.to,
    subject: `${jobs} for you today`,
    headers: out.headers,
    text: `Hi ${name},\n\nToday's search found ${jobs} that fit you. The best:\n\n${list.map((l) => `- ${l}`).join('\n')}\n\nSee them all: ${input.appUrl}/today${out.text}`,
    html: shell(
      p(`Hi ${esc(name)},`) +
        p(`Today's search found ${jobs} that fit you. The best:`) +
        `<ul style="font-size:16px;line-height:1.6;padding-left:20px">${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` +
        button(`${input.appUrl}/today`, 'See your jobs'),
      out.footer,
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
    text: `Hi ${name},\n\n${body}\n\nSee the passes: ${input.appUrl}/settings#plan`,
    html: shell(
      p(`Hi ${esc(name)},`) +
        p(esc(body)) +
        button(`${input.appUrl}/settings#plan`, 'See the passes'),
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
    'Your pass ended last week. Your profile, CVs and saved jobs are all still there. When you are ready for more fit checks and tailored CVs, a 7-day pass picks up where you left off.'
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
    text: `Hi ${name},\n\n${line}\n\nSee your plan: ${input.appUrl}/settings#plan`,
    html: shell(
      p(`Hi ${esc(name)},`) +
        p(esc(line)) +
        button(`${input.appUrl}/settings#plan`, 'See your plan'),
      'You get this because someone joined Jobmigo from your invite link.',
    ),
  }
}
