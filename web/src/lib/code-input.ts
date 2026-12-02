export const CODE_LENGTH = 6

/** Keep only digits and no more than a code's length, whatever was typed or pasted. */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '').slice(0, CODE_LENGTH)
}

/**
 * Find a sign-in code in copied text: six digits, alone or as `123 456` or `123-456`.
 * Returns an empty string when the text holds no code, so a stray copy is ignored.
 */
export function codeFromText(text: string): string {
  const match = /(?<!\d[\s-]?)(\d{3})[\s-]?(\d{3})(?![\s-]?\d)/.exec(text)
  return match ? `${match[1]}${match[2]}` : ''
}
