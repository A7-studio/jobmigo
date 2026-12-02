/** Words for signing in and greeting, kept apart from components so they can be tested. */

/** What to say when Google sends the person back with an error code. */
export function googleMessage(code: string | undefined): string | undefined {
  if (!code) return undefined
  if (code === 'account_not_linked') {
    return 'An account with this email already exists. Sign in once with an emailed code. After that, Continue with Google works too.'
  }
  if (code === 'access_denied') {
    return 'Google sign-in was cancelled. You can try again or use your email.'
  }
  return 'We could not sign you in with Google. Please try again or use your email.'
}

/** What to say when asking for a code, or using one, does not work. */
export function codeMessage(code: string | undefined, status?: number): string {
  switch (code) {
    case 'INVALID_OTP':
      return 'That code is not right. Check it and try again.'
    case 'OTP_EXPIRED':
      return 'That code has expired. Send a new one.'
    case 'TOO_MANY_ATTEMPTS':
      return 'Too many wrong tries. Send a new code.'
    case 'TOO_MANY_CODES':
      return 'Too many codes for this address. Try again in an hour.'
    case 'CODES_BUSY':
      return 'Sign-in codes are busy right now. Try again in a few minutes, or continue with Google.'
    case 'INVALID_EMAIL':
      return 'Enter a valid email address.'
    case 'CODE_NOT_SENT':
      return 'We could not send the code. Try again in a moment.'
  }
  if (status === 429) return 'Too many tries. Wait a minute, then try again.'
  return 'Something went wrong. Please try again.'
}

/** The first name to greet with, or null for a guest or a placeholder name. */
export function greetingName(full: string | null | undefined): string | null {
  const name = (full ?? '').trim()
  if (!name || name.toLowerCase() === 'anonymous') return null
  if (name.includes('@')) return name.split('@')[0] ?? null
  return name.split(/\s+/)[0] ?? null
}

/**
 * A page on this site to return to after signing in, or undefined. Only a plain path is
 * accepted, so a crafted link cannot send someone to another site.
 */
export function safeNext(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 300) return undefined
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return undefined
  }
  // Line breaks and other control characters have no place in an address.
  if ([...raw].some((c) => c.charCodeAt(0) < 32)) return undefined
  return raw
}
