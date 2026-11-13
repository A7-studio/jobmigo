import type { ReactNode, Ref } from 'react'
import { Icon } from './icons'
import type { IconName } from './icons'

export type Tone = 'primary' | 'quiet' | 'danger' | 'ghost' | 'ghost-danger'

/**
 * An action shown as an icon. The name is always there for screen readers, and it shows
 * on hover and focus; with `showLabel` it is written next to the icon, which a list does
 * for its first item so a new person learns what the icons mean.
 */
export function iconButtonClass(
  tone: Tone = 'quiet',
  showLabel = false,
  small = false,
): string {
  const shape = showLabel
    ? small
      ? 'min-h-9 gap-1.5 rounded-full px-3 text-[13px] font-bold'
      : 'min-h-11 gap-2 rounded-full px-4 text-sm font-bold'
    : small
      ? 'size-9 rounded-full'
      : 'size-11 rounded-full'
  const colour =
    tone === 'primary'
      ? 'border-accent-strong bg-accent-strong text-white hover:bg-accent-strong-hover'
      : tone === 'danger'
        ? 'border-border-strong bg-surface text-bad-ink hover:bg-surface-muted'
        : tone === 'ghost'
          ? 'border-transparent bg-transparent text-muted hover:bg-surface-muted hover:text-ink focus-visible:bg-surface-muted'
          : tone === 'ghost-danger'
            ? 'border-transparent bg-transparent text-muted hover:bg-surface-muted hover:text-bad-ink focus-visible:bg-surface-muted'
            : 'border-border-strong bg-surface text-ink hover:bg-surface-muted'
  return `group relative inline-flex shrink-0 items-center justify-center border transition disabled:cursor-not-allowed disabled:opacity-60 ${shape} ${colour}`
}

/** The name that appears on hover and focus. Hidden from screen readers: the button has it. */
export function Tip({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-9 left-1/2 z-20 -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs font-semibold whitespace-nowrap text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
    >
      {children}
    </span>
  )
}

type Common = {
  icon: IconName
  /** Its accessible name. It may say which item it belongs to. */
  label: string
  /** The few words shown on hover or beside the icon; the label when not given. */
  tip?: string
  tone?: Tone
  showLabel?: boolean
  /** For a row in a list, where 44 pixel circles crowd the line. */
  small?: boolean
}

export function IconButton({
  icon,
  label,
  tip,
  tone = 'quiet',
  showLabel = false,
  small = false,
  onClick,
  disabled,
  pressed,
  expanded,
  hasPopup,
  id,
  buttonRef,
}: Common & {
  onClick?: () => void
  disabled?: boolean
  pressed?: boolean
  expanded?: boolean
  hasPopup?: 'menu'
  id?: string
  buttonRef?: Ref<HTMLButtonElement>
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      id={id}
      aria-label={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-haspopup={hasPopup}
      disabled={disabled}
      onClick={onClick}
      className={iconButtonClass(tone, showLabel, small)}
    >
      <Icon name={icon} size={small ? 18 : 20} />
      {showLabel ? <span>{tip ?? label}</span> : <Tip>{tip ?? label}</Tip>}
    </button>
  )
}

/** A link that opens somewhere else, drawn like the icon buttons. */
export function IconLink({
  icon,
  label,
  tip,
  href,
  tone = 'quiet',
  showLabel = false,
  small = false,
}: Common & { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (opens in a new tab)`}
      className={iconButtonClass(tone, showLabel, small)}
    >
      <Icon name={icon} size={small ? 18 : 20} />
      {showLabel ? <span>{tip ?? label}</span> : <Tip>{tip ?? label}</Tip>}
    </a>
  )
}
