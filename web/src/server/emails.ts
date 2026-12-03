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

const darkStyles =
  '@media (prefers-color-scheme:dark){.jm-bg{background:#14140F!important}.jm-card{background:#1E1D1A!important;border-color:#33322D!important}.jm-text{color:#F2F0EA!important}.jm-muted{color:#B8B5AC!important}.jm-box{background:#262522!important;border-color:#4A4944!important}}@media only screen and (max-width:600px){.jm-pad{padding:24px 20px!important}}'

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

/**
 * `preheader` is the grey line an inbox shows after the subject. It is hidden in the
 * message itself. The layout is table based because Outlook and some phone apps ignore
 * most modern CSS.
 */
export function shell(
  body: string,
  footer: string,
  preheader?: string,
): string {
  const hidden = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px">${esc(preheader)}&#8199;&#847;&zwnj;&nbsp;&#8199;&#847;&zwnj;&nbsp;&#8199;&#847;&zwnj;&nbsp;</div>`
    : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>${darkStyles}</style></head><body class="jm-bg jm-text" style="margin:0;padding:0;background:#F3F1EA;font-family:${FONT};color:#1A1A18">${hidden}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="jm-bg" style="background:#F3F1EA"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px"><tr><td style="padding:0 4px 16px;font-size:24px;font-weight:800;letter-spacing:-0.5px;font-family:${FONT}">job<span style="color:#B04A27">migo</span></td></tr><tr><td class="jm-card" style="background:#FFFFFF;border:1px solid #E8E5DB;border-radius:16px;overflow:hidden"><div style="height:4px;background:#B04A27;line-height:4px;font-size:4px">&nbsp;</div><div class="jm-pad" style="padding:32px 32px 28px">${body}</div></td></tr><tr><td class="jm-muted" style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:#6B6A64;text-align:center;font-family:${FONT}">${footer}<br>Jobmigo, a product of A7Studio.</td></tr></table></td></tr></table></body></html>`
}

export const p = (text: string) =>
  `<p style="font-size:16px;line-height:1.6;margin:0 0 16px">${text}</p>`

/** A large title at the top of the card. */
export const heading = (text: string) =>
  `<h1 style="font-size:24px;line-height:1.25;font-weight:800;letter-spacing:-0.4px;margin:0 0 16px">${text}</h1>`

/** Small grey text for the less important lines. */
export const note = (text: string) =>
  `<p class="jm-muted" style="font-size:13px;line-height:1.6;color:#6B6A64;margin:16px 0 0">${text}</p>`

export const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px"><tr><td align="center" bgcolor="#B04A27" style="border-radius:12px"><a href="${esc(href)}" style="display:inline-block;background:#B04A27;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 28px;border-radius:12px;font-family:${FONT}">${esc(label)}</a></td></tr></table>`

export function signInCodeEmail(input: {
  to: string
  code: string
  /** Where Jobmigo lives, such as `https://usejobmigo.com`. No button without it. */
  appUrl?: string
}): EmailMessage {
  const link = input.appUrl ? `${input.appUrl.replace(/\/+$/, '')}/sign-in` : ''
  const text = [
    `Your Jobmigo sign-in code is ${input.code}`,
    '',
    'Enter it on the sign-in page. It works once and expires in 10 minutes.',
    link ? `\nOpen the sign-in page: ${link}` : '',
    '',
    'Did not ask for this? Ignore this email. Nobody is signed in unless they have this code, so do not share it with anyone.',
  ]
    .filter((line, i, all) => line !== '' || all[i - 1] !== '')
    .join('\n')
  const box = `<p class="jm-box" style="font-size:36px;font-weight:700;letter-spacing:8px;font-family:'Courier New',Courier,monospace;text-align:center;background:#FAF9F5;border:2px solid #E3E0D6;border-radius:12px;padding:20px 12px;margin:8px 0 20px;user-select:all;-webkit-user-select:all">${esc(input.code)}</p>`
  return {
    to: input.to,
    subject: `${input.code} is your Jobmigo sign-in code`,
    text,
    html: shell(
      p(
        'Your Jobmigo verification code is below. Tap or click it to select it, copy it and paste it into the sign-in page.',
      ) +
        box +
        (link ? button(link, 'Open the sign-in page') : '') +
        p(
          '<span class="jm-muted" style="font-size:14px;color:#4A4944">It works once and expires in 10 minutes.</span>',
        ) +
        p(
          '<span class="jm-muted" style="font-size:14px;color:#4A4944">Did not ask for this? Ignore this email. Nobody is signed in unless they have this code, so do not share it with anyone.</span>',
        ),
      'You are getting this because a sign-in code was asked for on this address.',
      `Your code is ${input.code}. It expires in 10 minutes.`,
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
      subject: message.subject.replace(/^\d{6} /, ''),
      error: error instanceof Error ? error.message : 'unknown',
    })
    return false
  }
}
