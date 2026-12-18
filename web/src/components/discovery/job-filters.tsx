import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '#/components/ui/icons'
import {
  JOB_TYPES,
  LEVELS,
  NO_FILTERS,
  PLACES,
  WORK_MODES,
  filtersActive,
  sourceLabel,
} from '#/lib/discovery-view'
import type { Filters } from '#/lib/discovery-view'
import { loadSaved, persistSaved, savedWith } from '#/lib/saved-filters'
import type { SavedFilter } from '#/lib/saved-filters'

type Option<T extends string | number> = { value: T; label: string }

const FITS: Option<Exclude<Filters['fit'], 'any'>>[] = [
  { value: 'strong', label: 'Strong match' },
  { value: 'good', label: 'Good match' },
  { value: 'possible', label: 'Possible match' },
]
const DAYS: Option<Exclude<Filters['days'], 0>>[] = [
  { value: 3, label: 'Last 3 days' },
  { value: 7, label: 'Last 7 days' },
  { value: 14, label: 'Last 14 days' },
]
const SORTS: Option<Filters['sort']>[] = [
  { value: 'foryou', label: 'For you' },
  { value: 'best', label: 'Best match' },
  { value: 'newest', label: 'Newest' },
]

const PILL =
  'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const PILL_IDLE =
  'border-border-strong bg-surface text-ink hover:bg-surface-muted'
const PILL_ON = 'border-accent-soft-ink/30 bg-accent-soft text-accent-soft-ink'

/** A menu under a pill: opens on click, closes on Escape, a click elsewhere or a choice. */
function Popover({
  label,
  active,
  children,
  align = 'start',
}: {
  label: ReactNode
  active: boolean
  children: (close: () => void) => ReactNode
  align?: 'start' | 'end'
}) {
  const [open, setOpen] = useState(false)
  // The menu is placed against the window, so a scrolling row of pills cannot clip it.
  const [place, setPlace] = useState<{
    top: number
    left?: number
    right?: number
  }>({
    top: 0,
  })
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  const toggle = () => {
    const box = root.current?.getBoundingClientRect()
    if (!open && box) {
      setPlace(
        align === 'end'
          ? { top: box.bottom + 8, right: window.innerWidth - box.right }
          : {
              top: box.bottom + 8,
              left: Math.min(box.left, window.innerWidth - 232),
            },
      )
    }
    setOpen((v) => !v)
  }
  useEffect(() => {
    if (!open) return
    const shut = () => setOpen(false)
    window.addEventListener('resize', shut)
    window.addEventListener('scroll', shut, true)
    return () => {
      window.removeEventListener('resize', shut)
      window.removeEventListener('scroll', shut, true)
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    root.current
      ?.querySelector<HTMLElement>(
        '[role="menuitemradio"][aria-checked="true"], [role="menuitemradio"], input',
      )
      ?.focus()
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const close = () => {
    setOpen(false)
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('button')?.focus(),
    )
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) return
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [
      ...(root.current?.querySelectorAll<HTMLElement>(
        '[role="menuitemradio"]',
      ) ?? []),
    ]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const step = e.key === 'ArrowDown' ? 1 : -1
    items[(at + step + items.length) % items.length]?.focus()
  }
  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={toggle}
        className={`${PILL} ${active ? PILL_ON : PILL_IDLE}`}
      >
        {label}
        <Icon name="chevron-down" size={14} />
      </button>
      {open ? (
        <div
          id={id}
          role="menu"
          style={place}
          className="fixed z-50 min-w-52 rounded-2xl border border-border bg-surface p-1.5 shadow-[0_12px_32px_rgba(26,26,24,0.14)]"
        >
          {children(close)}
        </div>
      ) : null}
    </div>
  )
}

function MenuOption({
  checked,
  onSelect,
  children,
}: {
  checked: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      onClick={onSelect}
      className="flex min-h-10 w-full items-center justify-between gap-6 rounded-xl px-3 text-left text-sm text-ink hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
    >
      <span className={checked ? 'font-bold' : undefined}>{children}</span>
      {checked ? <Icon name="check" size={16} /> : null}
    </button>
  )
}

/** One filter as a pill: its name when unset, its value when set. */
function FilterPill<T extends string | number>({
  name,
  value,
  unset,
  options,
  onChange,
}: {
  name: string
  value: T
  unset: T
  options: Option<T>[]
  onChange: (next: T) => void
}) {
  const chosen = options.find((o) => o.value === value)
  const on = value !== unset && chosen !== undefined
  return (
    <Popover
      active={on}
      label={
        <span>
          <span className="sr-only">{name}: </span>
          {on ? chosen.label : name}
        </span>
      }
    >
      {(close) => (
        <>
          <MenuOption
            checked={!on}
            onSelect={() => {
              onChange(unset)
              close()
            }}
          >
            Any {name.toLowerCase()}
          </MenuOption>
          {options.map((o) => (
            <MenuOption
              key={String(o.value)}
              checked={o.value === value}
              onSelect={() => {
                onChange(o.value)
                close()
              }}
            >
              {o.label}
            </MenuOption>
          ))}
        </>
      )}
    </Popover>
  )
}

/** Searches saved on this device: pick one, save the current one, or remove one. */
function SavedSearches({
  filters,
  onPick,
}: {
  filters: Filters
  onPick: (f: Filters) => void
}) {
  const [saved, setSaved] = useState<SavedFilter[]>([])
  const [name, setName] = useState('')
  // Read after the first paint: the server has no saved searches to render.
  useEffect(() => setSaved(loadSaved()), [])
  const store = (next: SavedFilter[]) => {
    setSaved(next)
    persistSaved(next)
  }
  const canSave = filtersActive(filters)
  return (
    <Popover
      active={false}
      align="end"
      label={
        <>
          <Icon name="bookmark" size={15} />
          <span className="sr-only sm:not-sr-only">
            Saved{saved.length > 0 ? ` (${saved.length})` : ''}
          </span>
        </>
      }
    >
      {(close) => (
        <div className="flex w-72 flex-col gap-1">
          {saved.length === 0 ? (
            <p className="px-3 py-2 text-[13px] text-muted">
              No saved searches yet. Set a search or filters, then save them
              here.
            </p>
          ) : (
            saved.map((s) => (
              <div key={s.name} className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <MenuOption
                    checked={false}
                    onSelect={() => {
                      onPick(s.filters)
                      close()
                    }}
                  >
                    <span className="truncate">{s.name}</span>
                  </MenuOption>
                </div>
                <button
                  type="button"
                  aria-label={`Remove saved search ${s.name}`}
                  onClick={() => store(saved.filter((x) => x.name !== s.name))}
                  className="grid size-9 shrink-0 place-items-center rounded-full text-faint hover:bg-surface-muted hover:text-ink"
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))
          )}
          {canSave ? (
            <form
              className="mt-1 flex gap-1.5 border-t border-border px-1.5 pt-2.5 pb-1"
              onSubmit={(e) => {
                e.preventDefault()
                if (!name.trim()) return
                store(savedWith(saved, name, filters))
                setName('')
                close()
              }}
            >
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Name for this search"
                placeholder="Name, e.g. Nairobi fintech"
                maxLength={40}
                className="min-h-9 min-w-0 flex-1 rounded-full border border-border-strong bg-surface px-3 text-sm"
              />
              <button
                type="submit"
                className="min-h-9 rounded-full bg-ink px-3.5 text-[13px] font-bold text-on-fill"
              >
                Save
              </button>
            </form>
          ) : null}
        </div>
      )}
    </Popover>
  )
}

/**
 * One search box and one row of filters for every list of jobs. Each filter is a pill
 * that shows its value once set; "Clear all" resets everything but the order.
 */
export function JobFilters({
  filters,
  onChange,
  sources,
}: {
  filters: Filters
  onChange: (next: Partial<Filters>) => void
  /** The job sites present, for the "Site" filter. */
  sources: readonly string[]
}) {
  const [text, setText] = useState(filters.query)
  const box = useRef<HTMLInputElement>(null)
  // A saved search or "Clear all" changes the words from outside.
  useEffect(() => setText(filters.query), [filters.query])
  // Wait for a pause in typing before narrowing the lists.
  useEffect(() => {
    if (text === filters.query) return
    const t = setTimeout(() => onChange({ query: text }), 250)
    return () => clearTimeout(t)
  }, [text, filters.query, onChange])
  // "/" jumps to the search box, as on most sites.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (
        e.key !== '/' ||
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT'
      )
        return
      e.preventDefault()
      box.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  const active = filtersActive(filters)

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-faint">
          <Icon name="search" size={19} />
        </span>
        <input
          ref={box}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && text) {
              e.preventDefault()
              setText('')
              onChange({ query: '' })
            }
          }}
          aria-label="Search your jobs by role, company or place"
          placeholder="Search by role, company or place"
          className="min-h-12 w-full rounded-full border border-border-strong bg-surface pr-12 pl-12 text-[15px] text-ink shadow-[0_1px_2px_rgba(26,26,24,0.04)] placeholder:text-faint focus:border-ink focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {text ? (
          <button
            type="button"
            aria-label="Clear the search"
            onClick={() => {
              setText('')
              onChange({ query: '' })
              box.current?.focus()
            }}
            className="absolute top-1/2 right-2.5 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-surface-muted hover:text-ink"
          >
            <Icon name="x" size={16} />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute top-1/2 right-4 hidden -translate-y-1/2 rounded-md border border-border px-1.5 text-xs text-faint md:block">
            /
          </kbd>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div
          role="group"
          aria-label="Filters"
          className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <FilterPill
            name="Location"
            value={filters.place}
            unset="any"
            options={PLACES}
            onChange={(place) => onChange({ place })}
          />
          <FilterPill
            name="Match"
            value={filters.fit}
            unset="any"
            options={FITS}
            onChange={(fit) => onChange({ fit })}
          />
          <FilterPill
            name="Date posted"
            value={filters.days}
            unset={0}
            options={DAYS}
            onChange={(days) => onChange({ days })}
          />
          <FilterPill
            name="Work style"
            value={filters.workMode}
            unset="any"
            options={WORK_MODES}
            onChange={(workMode) => onChange({ workMode })}
          />
          <FilterPill
            name="Level"
            value={filters.level}
            unset="any"
            options={LEVELS}
            onChange={(level) => onChange({ level })}
          />
          <FilterPill
            name="Job type"
            value={filters.jobType}
            unset="any"
            options={JOB_TYPES}
            onChange={(jobType) => onChange({ jobType })}
          />
          <button
            type="button"
            aria-pressed={filters.paid}
            onClick={() => onChange({ paid: !filters.paid })}
            className={`${PILL} ${filters.paid ? PILL_ON : PILL_IDLE}`}
          >
            {filters.paid ? <Icon name="check" size={14} /> : null}
            Shows salary
          </button>
          {sources.length > 1 ? (
            <FilterPill
              name="Site"
              value={filters.source}
              unset="any"
              options={sources.map((s) => ({
                value: s,
                label: sourceLabel(s),
              }))}
              onChange={(source) => onChange({ source })}
            />
          ) : null}
          {active ? (
            <button
              type="button"
              onClick={() => onChange({ ...NO_FILTERS, sort: filters.sort })}
              className="shrink-0 px-2 text-[13px] font-bold text-accent-soft-ink underline-offset-4 hover:underline"
            >
              Clear all
            </button>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 border-l border-border pl-2">
          <Popover
            active={false}
            align="end"
            label={
              <span>
                <span className="sr-only text-muted sm:not-sr-only">
                  Sort:{' '}
                </span>
                {SORTS.find((s) => s.value === filters.sort)?.label}
              </span>
            }
          >
            {(close) =>
              SORTS.map((s) => (
                <MenuOption
                  key={s.value}
                  checked={s.value === filters.sort}
                  onSelect={() => {
                    onChange({ sort: s.value })
                    close()
                  }}
                >
                  {s.label}
                </MenuOption>
              ))
            }
          </Popover>
          <SavedSearches filters={filters} onPick={(f) => onChange(f)} />
        </div>
      </div>
    </div>
  )
}
