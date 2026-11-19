import { useEffect } from 'react'
import { claimStoredRef, rememberRef } from '#/lib/referral-api'

/**
 * Keeps an invite code from the address (?ref=) in this browser, and once the person has an
 * account, tells the server which invite they came from. Renders nothing.
 */
export function InviteRef({ claim = false }: { claim?: boolean }) {
  useEffect(() => {
    rememberRef(window.location.search)
    if (claim) void claimStoredRef()
  }, [claim])
  return null
}
