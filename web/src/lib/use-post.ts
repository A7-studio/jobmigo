import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getJobPost } from './jobs-api'
import type { JobPost } from './jobs-api'
import { safeHref } from './jobs-view'

/**
 * `checking`: we are looking. `ready`: a CV may be downloaded. `gone`: it may not.
 * `ask`: we could not see the post, so the person says whether it opened.
 */
export type PostState = 'checking' | 'ready' | 'gone' | 'ask'

export function postState(
  post: JobPost | undefined,
  pending: boolean,
  /** What the person said: it opened, it did not, or nothing yet. */
  said: boolean | null,
): PostState {
  if (pending) return 'checking'
  // The check itself did not answer: the server decides, so ask.
  const status = post?.status ?? 'unsure'
  if (status === 'gone') return 'gone'
  if (status !== 'unsure') return 'ready'
  return said === null ? 'ask' : said ? 'ready' : 'gone'
}

/** Whether a job's post is there. No CV is downloaded for a post that is not. */
export function usePost(jobId: string) {
  const client = useQueryClient()
  const look = useQuery({
    queryKey: ['job-post', jobId],
    queryFn: async () => {
      const result = await getJobPost(jobId)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    staleTime: 60_000,
  })
  // Shared by every part of the page, and forgotten when the page is closed: posts close.
  const saidKey = ['job-post-said', jobId]
  const said = useQuery<boolean | null>({
    queryKey: saidKey,
    queryFn: () => client.getQueryData<boolean | null>(saidKey) ?? null,
    staleTime: Infinity,
  })
  const [again, setAgain] = useState(false)
  return {
    state: postState(look.data, look.isPending || again, said.data ?? null),
    /** Sent with a download, so the server knows whose word it is. */
    seen: said.data === true,
    href: safeHref(look.data?.url ?? null),
    say: (opened: boolean) => client.setQueryData(saidKey, opened),
    checkAgain: async () => {
      setAgain(true)
      client.setQueryData(saidKey, null)
      await look.refetch()
      setAgain(false)
    },
  }
}
