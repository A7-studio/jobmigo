import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { WHO_CHANGED, contactLine, remembered } from './export-contact'
import type { Remembered } from './export-contact'
import { getDetails } from './extension-api'
import { useMe } from './useMe'

/** The name and contact line the page is drawn with: as last used, else the account's. */
export function useWho() {
  const me = useMe()
  const account = me.data?.ok ? me.data.me : null
  const details = useQuery({
    queryKey: ['application-details'],
    queryFn: async () => {
      const result = await getDetails()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    staleTime: 60_000,
  })
  const [last, setLast] = useState<Remembered | null>(null)
  useEffect(() => {
    const read = () => setLast(remembered(window.localStorage))
    read()
    window.addEventListener(WHO_CHANGED, read)
    return () => window.removeEventListener(WHO_CHANGED, read)
  }, [])
  const name = (last?.name || account?.displayName || '').trim()
  const contact = (
    last?.contact || contactLine(account?.email, details.data)
  ).trim()
  const ready = last !== null && !me.isPending && !details.isPending
  return { name, contact, ready }
}
