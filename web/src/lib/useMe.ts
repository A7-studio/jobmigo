import { useQuery } from '@tanstack/react-query'
import { getMe } from '#/lib/auth.functions'

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => getMe() })
}

/**
 * Whether the person is trying Jobmigo as a guest: true or false once known, and
 * `undefined` while it is still being read, so nothing starts on a wrong guess.
 */
export function useGuest(): boolean | undefined {
  const me = useMe()
  if (!me.data) return undefined
  return me.data.ok ? me.data.me.guest : false
}
