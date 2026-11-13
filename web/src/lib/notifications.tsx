import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Note } from './prepare-view'

type Shown = Note & { id: number }
type Api = {
  notes: Shown[]
  notify: (note: Note) => void
  dismiss: (id: number) => void
}

const Context = createContext<Api | null>(null)
const MAX_SHOWN = 3

/** The small messages in the corner. One at a time per key, newest last, a few at most. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Shown[]>([])

  const notify = useCallback((note: Note) => {
    setNotes((current) => {
      if (current.some((n) => n.key === note.key)) return current
      const id = (current.at(-1)?.id ?? 0) + 1
      return [...current, { ...note, id }].slice(-MAX_SHOWN)
    })
  }, [])
  const dismiss = useCallback(
    (id: number) => setNotes((current) => current.filter((n) => n.id !== id)),
    [],
  )
  const value = useMemo(
    () => ({ notes, notify, dismiss }),
    [notes, notify, dismiss],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

/**
 * Tell the person something went wrong, without taking over the page. Use it for a
 * failure that needs nothing from them; a failure with a way out (a retry, a place to
 * go) belongs on the page beside the thing that failed.
 */
export function useErrorToast(): (text: string) => void {
  const { notify } = useNotifications()
  return useCallback(
    (text: string) =>
      notify({ key: `error:${Date.now()}:${text}`, text, tone: 'bad' }),
    [notify],
  )
}

export function useNotifications(): Api {
  const api = useContext(Context)
  if (!api) throw new Error('useNotifications needs NotificationsProvider')
  return api
}
