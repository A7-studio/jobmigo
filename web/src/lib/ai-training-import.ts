/** Turning a pasted list of platforms into tracker rows, and the sorted starter list. */
import type { Status, Tier } from './ai-training'

export type ImportRow = {
  platform: string
  tier: Tier | null
  url: string
  status?: Status
  nextStep?: string
  notes?: string
}

/** The most rows one import may hold. */
export const MAX_IMPORT = 300

/** Two names are the same platform if their letters and digits match. */
export const nameKey = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]/g, '')

const URL_RE = /https?:\/\/[^\s)\]|,]+/i
const MD_LINK = /\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/

/** A readable name from a web address: "https://www.perle.ai/x" gives "Perle". */
export function nameFromUrl(url: string): string {
  let host: string
  try {
    host = new URL(url).hostname
  } catch {
    return ''
  }
  const parts = host.replace(/^www\./, '').split('.')
  // "experts.afterquery.com" is AfterQuery's, not "Experts".
  const label = parts.length > 2 ? parts[parts.length - 2] : parts[0]
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const looksLikeHost = (text: string) => /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text)

/** One pasted line as a row, or null for a blank or heading-like line. */
export function parseLine(raw: string): ImportRow | null {
  let line = raw
    .trim()
    // List marks: "* [ ] ", "- ", "12. ".
    .replace(/^([*+-]|\d+[.)])\s+/, '')
    .replace(/^\[[ xX]?\]\s*/, '')
    .trim()
  if (line === '') return null

  let url = ''
  let linkText = ''
  const md = MD_LINK.exec(line)
  if (md) {
    linkText = md[1].trim()
    url = md[2]!
    line = line.replace(md[0], ' ').trim()
  } else {
    const bare = URL_RE.exec(line)
    if (bare) {
      url = bare[0].replace(/[.,;]+$/, '')
      line = line.replace(bare[0], ' ').trim()
    }
  }

  // Fields after the name: "Name, B, notes" or "Name | $10/hr" or "Name — link".
  const fields = line
    .split(/\s*[,|\u2014\u2013]\s*|\s+-\s+/)
    .map((f) => f.trim())
    .filter(Boolean)
  const tierField = fields.slice(1).find((f) => /^[A-D]$/i.test(f))
  const tier = tierField ? (tierField.toUpperCase() as Tier) : null

  let platform = fields[0] ?? ''
  if (platform === '' || /^https?:/i.test(platform)) {
    platform = linkText && !looksLikeHost(linkText) ? linkText : ''
  }
  if (platform === '' && url) platform = nameFromUrl(url)
  platform = platform.replace(/\s+/g, ' ').slice(0, 80).trim()
  if (platform === '' || nameKey(platform) === '') return null
  return { platform, tier, url: url.slice(0, 500) }
}

/** Every row in pasted text, the first of each name kept. */
export function parseList(text: string): ImportRow[] {
  const seen = new Set<string>()
  const rows: ImportRow[] = []
  for (const line of text.split(/\r?\n/)) {
    const row = parseLine(line)
    if (!row) continue
    const key = nameKey(row.platform)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push(row)
  }
  return rows
}

const row = (
  platform: string,
  tier: Tier,
  url = '',
  extra: Partial<ImportRow> = {},
): ImportRow => ({ platform, tier, url, ...extra })

/**
 * The list sorted on 2026-12-29 (outputs/jobmigo-phase2-plan.md). Pay and Kenya
 * eligibility are not checked; that is the first job for each.
 */
export const STARTER_LIST: readonly ImportRow[] = [
  // Tier A: already moving.
  row('G2i', 'A', 'https://talent.g2i.ai/', {
    status: 'assessment_pending',
    nextStep: 'Do the "Teleport TTL-based fallback caching" assessment',
  }),
  row('micro1', 'A', 'https://www.micro1.ai/experts/opportunities', {
    status: 'interview_invited',
    nextStep: 'Book the Backend (RL environments) interview',
  }),
  row('AfterQuery', 'A', 'https://experts.afterquery.com/', {
    status: 'applied',
    nextStep: 'Finish verification',
  }),
  row('Deccan AI', 'A', 'https://deccanexperts.ai/', {
    status: 'assessment_pending',
    nextStep: 'Do the assessment',
  }),
  row('Sovrano AI', 'A', 'https://sovrano.ai/', { nextStep: 'Apply' }),
  // Tier B: coding-expert platforms.
  row('Mercor', 'B', 'https://mercor.com/'),
  row('Alignerr', 'B', 'https://alignerr.com/'),
  row('DataAnnotation', 'B', 'https://dataannotation.tech/'),
  row('Turing', 'B', 'https://work.turing.com/jobs?expertise=software'),
  row('Toptal', 'B'),
  row('Braintrust', 'B'),
  row('Invisible Tech', 'B', 'https://invisible.email/apply'),
  row('Surge AI', 'B', 'https://surgehq.ai/'),
  row('Mindrift', 'B', 'https://mindrift.ai/'),
  row('Revelo', 'B', 'https://www.revelo.com/'),
  row('index.dev', 'B', 'https://www.index.dev/ai-training'),
  row('Meridial', 'B', 'https://www.meridial.ai/become-an-expert'),
  row('Perle', 'B', 'https://www.perle.ai/experts/'),
  row('Rise Data Labs', 'B', 'https://experts.risedatalabs.com/'),
  row('AlignedHQ', 'B', 'https://alignedhq.ai/'),
  row('Terac', 'B'),
  row('CNTXT', 'B', 'https://www.cntxt.tech/'),
  row('Ethos AI', 'B', 'https://agent.askethos.com/'),
  row('SME Careers', 'B', 'https://sme.careers/dashboard/'),
  row('Scale AI', 'B', 'https://scale.com/'),
  row('Labelbox', 'B', 'http://labelbox.com/careers'),
  row('Innodata', 'B', 'https://innodatacareers.com/?dept=Engineering'),
  row('iMerit Scholars', 'B', 'https://imerit.ai/products/scholars/'),
  row('xAI', 'B', 'http://x.ai/careers', {
    notes:
      'Tutor roles are often staff jobs with location limits: check first.',
  }),
  // Tier C: general AI data work.
  row('Appen', 'C', 'http://connect.appen.com/register'),
  row('TELUS Digital', 'C'),
  row('OneForma', 'C', 'https://www.oneforma.com/'),
  row(
    'RWS TrainAI',
    'C',
    'https://www.rws.com/artificial-intelligence/train-ai-data-services/',
  ),
  row('Welocalize', 'C', 'http://welocalize.com/careers'),
  row('Toloka', 'C', 'https://toloka.ai/careers'),
  row('Globik', 'C', 'https://workforce.globik.ai/'),
  row('YPAI', 'C', 'https://freelancer.ypai.ai/'),
  row('Open Train AI', 'C'),
  row('Expertwoka', 'C', 'https://expertwoka.com/'),
  row('Mindy Teams', 'C', 'https://mindy-teams.com/'),
  row('TaskVerse', 'C'),
  row('RealTrainAI', 'C', 'https://www.realtrainai.com/apply'),
  row('Pasiflora AI', 'C', 'https://www.pasifloraai.com/signup'),
  row('Applied Work', 'C', 'http://appliedwork.ai'),
  row('HumanSignal', 'C', 'https://humansignal.com/'),
  row('SuperAnnotate', 'C'),
  row('FreshTalent', 'C'),
  row('Stellar AI', 'C'),
  row('RemoteNexa AI', 'C', 'https://www.remotenexaai.com/'),
  row('Farwrk', 'C', 'https://www.farwrk.com/apply'),
  row('Prolific', 'C', 'https://www.prolific.com/'),
]
