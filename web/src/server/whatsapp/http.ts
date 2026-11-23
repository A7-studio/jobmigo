import { forward } from '../profile/http'
import type { ProfileHttpDeps } from '../profile/http'

/** The engine checks the number and the code; these only pass them through. */
export type WhatsappHttpDeps = ProfileHttpDeps

const BASE = '/internal/whatsapp'

export const handleWhatsapp = (request: Request, deps: WhatsappHttpDeps = {}) =>
  forward(request, deps, { method: 'GET', path: BASE })

/** Send a confirmation code to the number in the body. */
export const handleWhatsappNumber = (
  request: Request,
  deps: WhatsappHttpDeps = {},
) =>
  forward(request, deps, {
    method: 'POST',
    path: `${BASE}/number`,
    withBody: true,
  })

export const handleWhatsappVerify = (
  request: Request,
  deps: WhatsappHttpDeps = {},
) =>
  forward(request, deps, {
    method: 'POST',
    path: `${BASE}/verify`,
    withBody: true,
  })

export const handleWhatsappStop = (
  request: Request,
  deps: WhatsappHttpDeps = {},
) => forward(request, deps, { method: 'POST', path: `${BASE}/stop` })

export const handleWhatsappResume = (
  request: Request,
  deps: WhatsappHttpDeps = {},
) => forward(request, deps, { method: 'POST', path: `${BASE}/resume` })

export const handleWhatsappRemove = (
  request: Request,
  deps: WhatsappHttpDeps = {},
) => forward(request, deps, { method: 'DELETE', path: BASE })
