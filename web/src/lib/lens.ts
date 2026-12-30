/** The lens: what a job asks for, and which lines of the CV show it. No model call. */

import type { EvaluatedRequirement, KitContent } from './jobs-api'
import { blocksOf } from './kit-view'

/**
 * `shown`: a line of this CV rests on a fact that meets it. `elsewhere`: the profile
 * meets it, but no line here does. `missing`: nothing confirmed meets it.
 */
export type LensStatus = 'shown' | 'elsewhere' | 'missing'

export type LensItem = {
  need: string
  important: boolean
  status: LensStatus
  paths: string[]
}

export const LENS_WORDS: Record<LensStatus, string> = {
  shown: 'Shown',
  elsewhere: 'Not in this CV',
  missing: 'Missing',
}

/** `added` holds the lines the person wrote for a need since the fit check. */
export function lensItems(
  requirements: readonly EvaluatedRequirement[],
  content: KitContent,
  added: Readonly<Record<string, string>> = {},
): LensItem[] {
  const blocks = blocksOf(content)
  return requirements.map((r) => {
    const facts = new Set(r.evidence.map((e) => e.id))
    const paths = blocks
      .filter(
        (l) =>
          l.block.sources.some((s) => facts.has(s.id)) ||
          l.block.text === added[r.need],
      )
      .map((l) => l.path)
    const status: LensStatus =
      paths.length > 0 ? 'shown' : facts.size > 0 ? 'elsewhere' : 'missing'
    return {
      need: r.need,
      important: r.importance === 'important',
      status,
      paths,
    }
  })
}

/** The jobs on the CV a new line can go under, newest content order kept. */
export function jobsOn(content: KitContent): { path: string; label: string }[] {
  if (content.docType !== 'cv') return []
  return content.entries.flatMap((entry, n) =>
    entry.kind === 'experience'
      ? [{ path: `entries.${n + 1}`, label: entry.heading }]
      : [],
  )
}

/** The numbers in a line, so the person can be asked whether they are true. */
export const numbersIn = (text: string): string[] =>
  text.match(/\d[\d,.]*%?/g)?.map((n) => n.replace(/[.,]$/, '')) ?? []
