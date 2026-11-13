import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Moment } from './moments'

type Shown = Moment & { id: number }
type Api = {
  moment: Shown | null
  celebrate: (moment: Moment) => void
  dismiss: () => void
}

const Context = createContext<Api | null>(null)

/** One moment at a time: a new one replaces the one still showing. */
export function CelebrationProvider({ children }: { children: ReactNode }) {
  const [moment, setMoment] = useState<Shown | null>(null)
  const celebrate = useCallback((next: Moment) => {
    setMoment((current) => ({ ...next, id: (current?.id ?? 0) + 1 }))
  }, [])
  const dismiss = useCallback(() => setMoment(null), [])
  const value = useMemo(
    () => ({ moment, celebrate, dismiss }),
    [moment, celebrate, dismiss],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useCelebrations(): Api {
  const api = useContext(Context)
  if (!api) throw new Error('useCelebrations needs CelebrationProvider')
  return api
}
