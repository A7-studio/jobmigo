import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useCelebrations } from './celebrations'
import { remember } from './export-contact'
import { appliedCount, exportKit, trackJob } from './jobs-api'
import type { Job, KitVersion } from './jobs-api'
import { safeHref } from './jobs-view'
import { docLabel, kitCopy } from './kit-view'
import { momentFor } from './moments'
import { saveFile } from './save-file'
import { stageChange } from './tracking-view'
import { usePost } from './use-post'
import { useKept } from './use-today'
import { useWho } from './use-who'

/** The documents a person applies with: the newest of each, without the answers. */
export function applyFiles(versions: readonly KitVersion[]): KitVersion[] {
  const newest = new Map<string, KitVersion>()
  for (const v of versions) {
    const seen = newest.get(v.docType)
    if (v.docType !== 'answers' && (!seen || v.version > seen.version))
      newest.set(v.docType, v)
  }
  return [...newest.values()]
}

/**
 * One press to apply: open the posting and save the CV and letter. Nothing is saved for a
 * posting that is gone; when we cannot tell, the person says whether it opened first.
 * Then the question whether it was sent waits, on this browser, until it is answered.
 * Nothing is sent.
 */
export function useApply(job: Job) {
  const client = useQueryClient()
  const { celebrate } = useCelebrations()
  const { kept, setOpened } = useKept()
  const who = useWho()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const posting = safeHref(job.sourceUrl)
  const post = usePost(job.id)
  // The posting was opened, and we wait to hear whether it was there.
  const [opening, setOpening] = useState(false)

  async function apply(files: readonly KitVersion[]): Promise<boolean> {
    setProblem(null)
    if (post.state === 'gone' || post.state === 'checking') return false
    // Opened at once: a window asked for after the downloads would be blocked.
    if (posting) window.open(posting, '_blank', 'noopener,noreferrer')
    if (post.state === 'ask') {
      setOpening(true)
      return false
    }
    return save(files, post.seen)
  }

  async function save(files: readonly KitVersion[], postSeen: boolean) {
    setBusy(true)
    for (const doc of files) {
      const result = await exportKit(job.id, doc.id, {
        format: 'pdf',
        name: who.name,
        ...(who.contact ? { contact: who.contact } : {}),
        ...(postSeen ? { postSeen } : {}),
      })
      if (!result.ok) {
        setProblem(kitCopy(result.code).body)
        // It closed since we looked: show that, not only the refusal.
        if (result.code === 'post_gone') void post.checkAgain()
        setBusy(false)
        return false
      }
      saveFile(result.data.blob, result.data.filename)
    }
    remember(window.localStorage, { name: who.name, contact: who.contact })
    setBusy(false)
    setOpened(job.id, true)
    return true
  }

  async function sent(): Promise<boolean> {
    setProblem(null)
    setBusy(true)
    const before = await appliedCount()
    const result = await trackJob(job.id, stageChange('applied', job))
    setBusy(false)
    if (!result.ok) {
      setProblem('That was not saved. Try again.')
      return false
    }
    client.setQueryData(['job-workspace', job.id], result.data)
    const moment = momentFor(job, result.data, before ?? 1)
    if (moment) celebrate(moment)
    setOpened(job.id, false)
    await client.invalidateQueries({ queryKey: ['jobs'] })
    return true
  }

  return {
    who,
    posting,
    busy,
    problem,
    asking: kept?.opened.includes(job.id) ?? false,
    post,
    opening,
    /** The answer to "did the job post open?". Yes saves the files, no saves nothing. */
    opened: async (yes: boolean, files: readonly KitVersion[]) => {
      post.say(yes)
      setOpening(false)
      if (yes) await save(files, true)
    },
    apply,
    sent,
    notYet: () => setOpened(job.id, false),
  }
}

/** "Saves your CV and cover letter and opens the posting." */
export const applyNote = (
  files: readonly KitVersion[],
  posting: string | null,
): string =>
  `Saves your ${files.map((d) => docLabel(d.docType).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())).join(' and ')}${posting ? ' and opens the posting' : ''}. Nothing is sent for you.`
