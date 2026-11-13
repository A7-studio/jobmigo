import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from './icons'
import type { IconName } from './icons'
import { IconButton } from './icon-button'

export type MenuItem = {
  label: string
  icon?: IconName
  onSelect: () => void
  disabled?: boolean
}

/**
 * The actions you rarely need, behind one "more" icon. It opens on click, closes on
 * Escape, a click elsewhere or a choice, moves with the arrow keys, and gives focus back.
 */
export function ActionMenu({
  label,
  items,
  icon = 'more',
}: {
  label: string
  items: MenuItem[]
  icon?: IconName
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    root.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')
      ?.focus()
    const away = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  function close(refocus: boolean) {
    setOpen(false)
    if (refocus) {
      requestAnimationFrame(() =>
        root.current?.querySelector<HTMLElement>('button')?.focus(),
      )
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const entries = [
      ...(root.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? []),
    ]
    if (entries.length === 0) return
    const at = entries.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    entries[(at + step + entries.length) % entries.length]?.focus()
  }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <IconButton
        icon={icon}
        label={label}
        expanded={open}
        hasPopup="menu"
        onClick={() => setOpen((v) => !v)}
      />
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute right-0 z-30 mt-2 flex min-w-44 flex-col rounded-xl border border-border bg-surface p-1 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                close(true)
                item.onSelect()
              }}
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-ink hover:bg-surface-muted focus-visible:bg-surface-muted disabled:opacity-60"
            >
              {item.icon ? <Icon name={item.icon} size={18} /> : null}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
