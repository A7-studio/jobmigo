import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { listMatches } from './discovery-api'
import { listJobs } from './jobs-api'
import { listPreparations } from './prepare-api'
import {
  decidedToday,
  keepDecided,
  keepList,
  keptList,
  todayCards,
} from './today'
import { useGuest } from './useMe'

/** The value of an API call, or an error the query can hold. */
export async function value<T>(
  call: Promise<{ ok: true; data: T } | { ok: false; code: string }>,
): Promise<T> {
  const result = await call
  if (!result.ok) throw new Error(result.code)
  return result.data
}

type Kept = { decided: number; opened: string[]; asked: string[] }
const KEPT = ['today-kept']
const readKept = (): Kept => ({
  decided: decidedToday(window.localStorage),
  opened: keptList(window.localStorage, 'opened'),
  asked: keptList(window.localStorage, 'asked'),
})

/** What this browser remembers for Today, shared by every part of the page. */
export function useKept() {
  const client = useQueryClient()
  const kept = useQuery({ queryKey: KEPT, queryFn: readKept, retry: false })
  const setOpened = useCallback(
    (jobId: string, on: boolean) => {
      const now = readKept()
      const opened = now.opened.filter((id) => id !== jobId)
      if (on) opened.unshift(jobId)
      keepList(window.localStorage, 'opened', opened)
      client.setQueryData<Kept>(KEPT, { ...now, opened })
    },
    [client],
  )
  const setAsked = useCallback(
    (question: string) => {
      const now = readKept()
      const asked = [question, ...now.asked.filter((q) => q !== question)]
      keepList(window.localStorage, 'asked', asked)
      client.setQueryData<Kept>(KEPT, { ...now, asked })
    },
    [client],
  )
  const addDecided = useCallback(
    (by: 1 | -1) => {
      const now = readKept()
      const decided = Math.max(0, now.decided + by)
      keepDecided(window.localStorage, decided)
      client.setQueryData<Kept>(KEPT, { ...now, decided })
    },
    [client],
  )
  return { kept: kept.data, setOpened, setAsked, addDecided }
}

/** Everything Today and the bell need. Both read this, so they always agree. */
export function useToday() {
  const guest = useGuest()
  const { kept } = useKept()
  const jobs = useQuery({
    queryKey: ['jobs', 'saved'],
    queryFn: () => value(listJobs('saved')),
    retry: false,
  })
  const preparations = useQuery({
    queryKey: ['preparations'],
    queryFn: () => value(listPreparations()),
    retry: false,
  })
  const matches = useQuery({
    queryKey: ['discovery-matches', 'new'],
    // A guest has no daily search.
    enabled: guest === false,
    queryFn: () => value(listMatches('new')),
    retry: false,
    staleTime: 30_000,
  })
  const cards =
    kept &&
    jobs.data &&
    preparations.data &&
    (guest === true || !matches.isPending)
      ? todayCards({
          jobs: jobs.data,
          preparations: preparations.data,
          matches: matches.data ?? [],
          ...kept,
        })
      : null
  return {
    cards,
    jobs: jobs.data ?? [],
    preparing: (preparations.data ?? []).filter((p) => p.status === 'running'),
    failed: jobs.isError || preparations.isError,
  }
}
