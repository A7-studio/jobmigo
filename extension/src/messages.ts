import type {
  AnswerResponse,
  AppliedResponse,
  ProfileResponse,
  ResumeResponse,
  Usage,
} from './api'
import type { QueueJob } from './queue'

/** What the page and the popup can ask the background worker. */
export type Request =
  | { type: 'status' }
  | { type: 'connect'; code: string }
  | { type: 'disconnect' }
  | { type: 'start'; host: string; jobId?: string }
  | { type: 'resume'; url: string }
  | { type: 'applied'; url: string }
  | { type: 'answer'; url: string; question: string }
  | QueueRequest

/** The apply queue's requests, answered only by the private build. */
export type QueueRequest =
  | { type: 'queue' }
  | { type: 'queue-start'; jobId: string }
  | { type: 'queue-link'; jobId: string; url: string }
  | { type: 'queue-next'; jobId: string; applied: boolean }
  | { type: 'queue-stop' }

export type Reply<T> = { ok: true; data: T } | { ok: false; code: string }

export type Status = { connected: boolean; usage: Usage | null }
export type Start = ProfileResponse & { usage: Usage }

export type Send = <T>(request: Request) => Promise<Reply<T>>

/** The job being applied to, and whether this tab is the one its form was filled in. */
export type QueueView = { current: QueueJob | null; filledHere: boolean }

export type Resume = ResumeResponse

export type Applied = AppliedResponse
export type Answer = AnswerResponse
