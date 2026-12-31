import type { QueryClient } from '@tanstack/react-query'
import { runDiscovery } from './discovery-api'
import { SETUP_TRACK_NAME } from './setup-view'
import { createTrack, listTracks, patchPreferences } from './tracks-api'

/** Save what someone looks for. Returns the code when it failed, else null. */
export async function saveSetup(
  answered: Record<string, unknown>,
): Promise<string | null> {
  const found = await listTracks()
  if (!found.ok) return found.code
  // Use a kind of work they already have for jobs, so nothing is duplicated.
  let id = found.data.find((t) => t.kind === 'job')?.id
  if (id === undefined) {
    const made = await createTrack(SETUP_TRACK_NAME, 'job')
    if (!made.ok) return made.code
    id = made.data.id
  }
  const saved = await patchPreferences(id, answered)
  return saved.ok ? null : saved.code
}

/** The first search starts now, so there is something to look at in a minute. */
export function startSearch(client: QueryClient) {
  const look = () => {
    void client.invalidateQueries({ queryKey: ['discovery'] })
    void client.invalidateQueries({ queryKey: ['discovery-matches'] })
  }
  void runDiscovery().then(look)
  // The call above answers only at the end: look once it has begun, to say so.
  window.setTimeout(look, 1500)
}
