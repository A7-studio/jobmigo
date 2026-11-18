/** Replaced at build time; the address of the Jobmigo site this build talks to. */
declare const JOBMIGO_URL: string
export const BASE_URL: string =
  typeof JOBMIGO_URL === 'string' ? JOBMIGO_URL : ''
