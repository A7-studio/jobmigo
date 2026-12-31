/** What a job card says. Only what the posting states: nothing is guessed or made up. */

import type { Match } from './discovery-api'
import {
  JOB_TYPES,
  LEVELS,
  cardReasons,
  labelOf,
  placeText,
} from './discovery-view'
import type { IconName } from '#/components/ui/icons'

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  ndash: '-',
  mdash: '-',
  hellip: '…',
  bull: '•',
}

/** Letters a site sent in the wrong encoding, put right, or dropped when cut short. */
const repair = (text: string): string =>
  text.replace(
    /[\u00c2-\u00f4][\u0080-\u00bf]*[\u0080-\u009f][\u0080-\u00bf]*/g,
    (run) => {
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(
          Uint8Array.from(run, (c) => c.charCodeAt(0)),
        )
      } catch {
        return ''
      }
    },
  )

/** A feed's text as a person would read it: "hims &#038; hers" is "hims & hers". */
export function plain(text: string): string {
  const decoded = text.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,6}));/gi,
    (whole, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED[name.toLowerCase()] ?? whole
      const code = dec ? Number(dec) : parseInt(hex ?? '', 16)
      return code > 31 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    },
  )
  return repair(decoded)
    .replace(/[\u0080-\u009f]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .trim()
}

/** How much of a description the server sends (see `match_out` in the engine). */
const SENT = 600

/** "5-10 years" from a label such as "Senior (5-10 years)" on a line of its own. */
const years = (m: Pick<Match, 'snippet'>): string | null =>
  /^[\w -]{0,30}\((\d{1,2}(?:-\d{1,2}|\+)? years?)\)$/m.exec(m.snippet)?.[1] ??
  null

/** The industry, when the site gives one, and the posting's own first words. */
export function aboutJob(m: Pick<Match, 'title' | 'snippet' | 'source'>): {
  industry: string | null
  text: string
} {
  const lines = plain(m.snippet)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  // Feeds repeat the title on the first line. The card already shows it.
  if (lines[0]?.toLowerCase() === plain(m.title).toLowerCase()) lines.shift()
  // MyJobMag puts the industry on a line of its own, before the description.
  const industry =
    m.source === 'myjobmag' && lines.length > 1 && lines[0].length <= 60
      ? lines.shift()!
      : null
  // Jobgether sends labels ("Full time", "Senior (5-10 years)") in place of a description.
  const text = m.source === 'jobgether' && years(m) ? '' : lines.join(' ')
  // The server sends only the start, so a sentence cut in the middle says so.
  const cut =
    text !== '' && m.snippet.length >= SENT && !/[.!?…:”")]$/.test(text)
  return { industry, text: cut ? `${text.replace(/\s+\S*$/, '')}…` : text }
}

/** "13440-23040 USD" is easier to read as "13,440-23,040 USD". */
export const payText = (salary: string): string =>
  plain(salary).replace(/(?<![\d.,])\d{4,}(?![\d,])/g, (n) =>
    n.replace(/\B(?=(\d{3})+$)/g, ','),
  )

const WAYS = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' }

/** The facts row. A fact the posting does not state is left out. */
export function jobFacts(
  m: Match,
  country = '',
): { icon: IconName; text: string }[] {
  const own = plain(m.location ?? '')
  // "Nairobi, Kenya" says more than "In Kenya".
  const place =
    m.reach === 0 && own && own.toLowerCase() !== country.toLowerCase()
      ? own
      : plain(placeText(m, country))
  const way = m.facts.workMode ? WAYS[m.facts.workMode] : null
  const facts: { icon: IconName; text: string | null }[] = [
    { icon: 'pin', text: place },
    {
      icon: 'briefcase',
      text:
        way && !place.toLowerCase().includes(way.toLowerCase()) ? way : null,
    },
    { icon: 'clock', text: labelOf(JOB_TYPES, m.facts.jobType) },
    {
      icon: 'layers',
      text:
        [labelOf(LEVELS, m.facts.level), years(m)].filter(Boolean).join(', ') ||
        null,
    },
  ]
  return facts.flatMap((f) =>
    f.text === null ? [] : [{ icon: f.icon, text: f.text }],
  )
}

/** The one reason worth a line on the card: your skills first, never the place again. */
export const topReason = (m: Pick<Match, 'reasons'>): string | undefined => {
  const reasons = cardReasons(m, 9).filter((r) => !/^Remote, /.test(r))
  return reasons.find((r) => r.startsWith('Mentions your skills')) ?? reasons[0]
}
