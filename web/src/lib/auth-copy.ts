/** Words for signing in and greeting, kept apart from components so they can be tested. */

/** What to say when Google sends the person back with an error code. */
export function googleMessage(code: string | undefined): string | undefined {
  if (!code) return undefined
  if (code === 'account_not_linked') {
    return 'An account with this email already exists. Sign in with your password, then confirm your email from the message we sent. After that, Continue with Google works too.'
  }
  if (code === 'access_denied') {
    return 'Google sign-in was cancelled. You can try again or use your email.'
  }
  return 'We could not sign you in with Google. Please try again or use your email.'
}

/** The first name to greet with, or null for a guest or a placeholder name. */
export function greetingName(full: string | null | undefined): string | null {
  const name = (full ?? '').trim()
  if (!name || name.toLowerCase() === 'anonymous') return null
  if (name.includes('@')) return name.split('@')[0] ?? null
  return name.split(/\s+/)[0] ?? null
}
