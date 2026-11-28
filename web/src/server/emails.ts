import { getEmailProvider } from './mail'
import type { EmailMessage, EmailProvider } from './mail'
import { logger } from './logger'

/** HTML-escape anything a person typed before it goes into a message. */
export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function shell(body: string, footer: string): string {
  return `<!doctype html><html><body style="margin:0;background:#FAF9F5;font-family:Arial,Helvetica,sans-serif;color:#1A1A18"><div style="max-width:520px;margin:0 auto;padding:32px 20px"><p style="font-size:22px;font-weight:700;margin:0 0 20px">job<span style="color:#B04A27">migo</span></p>${body}<p style="font-size:12px;color:#5E5D59;margin-top:28px">${footer} Jobmigo, a product of A7Studio.</p></div></body></html>`
}

export const p = (text: string) =>
  `<p style="font-size:16px;line-height:1.6">${text}</p>`

export const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#B04A27;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 24px;border-radius:12px;display:inline-block">${esc(label)}</a></p>`

const IGNORE = 'If this was not you, ignore this email and nothing will happen.'

export function verifyEmail(input: {
  to: string
  name: string
  url: string
}): EmailMessage {
  const name = input.name.trim().split(/\s+/)[0] || 'there'
  return {
    to: input.to,
    subject: 'Confirm your email for Jobmigo',
    text: `Hi ${name},\n\nConfirm your email so we know it is really you:\n${input.url}\n\n${IGNORE}`,
    html: shell(
      p(`Hi ${esc(name)},`) +
        p('Confirm your email so we know it is really you.') +
        button(input.url, 'Confirm my email') +
        p(`<span style="font-size:14px;color:#4A4944">${IGNORE}</span>`),
      'You are getting this because someone used this address to join Jobmigo.',
    ),
  }
}

export function resetEmail(input: { to: string; url: string }): EmailMessage {
  return {
    to: input.to,
    subject: 'Reset your Jobmigo password',
    text: `Choose a new password here (the link works for one hour):\n${input.url}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`,
    html: shell(
      p('Choose a new password. The link works for one hour.') +
        button(input.url, 'Choose a new password') +
        p(
          '<span style="font-size:14px;color:#4A4944">If you did not ask for this, ignore this email. Your password stays the same.</span>',
        ),
      'You are getting this because a password reset was asked for on this address.',
    ),
  }
}

export function receiptEmail(input: {
  to: string
  label: string
  /** The day the pass now ends, or null when it was not said. */
  endsOn: string | null
  /** Set when the payment became extra days of this bigger pass instead. */
  addedTo: string | null
  /** The amount already written in its own currency, such as `KES 699`. */
  price: string
  reference: string
  appUrl: string
}): EmailMessage {
  const price = input.price
  const until = input.endsOn ? ` until ${input.endsOn}` : ''
  const what = input.addedTo
    ? `You already had a ${input.addedTo}, which is bigger than the one you paid for, so this payment added days to it. It is on${until}. It did not start a new allowance; Plan and billing shows when the next one starts.`
    : `Your ${input.label} pass is on${until}.`
  const row = (name: string, value: string) =>
    `<tr><td style="color:#4A4944;padding-right:16px">${name}</td><td>${value}</td></tr>`
  return {
    to: input.to,
    subject: input.addedTo
      ? 'Your Jobmigo payment added days to your pass'
      : `Your Jobmigo ${input.label} pass is on`,
    text: `Thank you. ${what}\n\nPaid: ${price} (taxes included)\nReference: ${input.reference}\n\nOpen Jobmigo: ${input.appUrl}\n\nQuestions about this payment? Reply to this email and quote the reference.`,
    html: shell(
      p(esc(`Thank you. ${what}`)) +
        `<table style="font-size:15px;line-height:1.7;margin:8px 0">${row('Bought', esc(input.label))}${row('Paid', `${esc(price)}, taxes included`)}${row('Reference', esc(input.reference))}</table>` +
        button(input.appUrl, 'Open Jobmigo') +
        p(
          '<span style="font-size:14px;color:#4A4944">Questions about this payment? Reply to this email and quote the reference.</span>',
        ),
      'This is your receipt.',
    ),
  }
}

export function supportReplyEmail(input: {
  to: string
  subject: string
  body: string
  appUrl: string
}): EmailMessage {
  const link = `${input.appUrl}/support`
  return {
    to: input.to,
    subject: `Re: ${input.subject}`,
    text: `${input.body}\n\nReply in Jobmigo: ${link}`,
    html: shell(
      `<p style="font-size:16px;line-height:1.6;white-space:pre-wrap">${esc(input.body)}</p>` +
        button(link, 'Reply in Jobmigo'),
      'This is an answer from Jobmigo support. Replies by email are not read; use the button.',
    ),
  }
}

/**
 * Send without ever breaking the caller. A failed email must not undo a sign-up or a
 * payment, so the error is logged (no address) and swallowed.
 */
export async function sendQuietly(
  message: EmailMessage,
  provider: EmailProvider = getEmailProvider(),
): Promise<boolean> {
  try {
    await provider.send(message)
    return true
  } catch (error) {
    logger.warn('email not sent', {
      subject: message.subject,
      error: error instanceof Error ? error.message : 'unknown',
    })
    return false
  }
}
