import type {
  AnswerResponse,
  AppliedResponse,
  ProfileResponse,
  ResumeResponse,
  Usage,
} from './api'

/** What the page and the popup can ask the background worker. */
export type Request =
  | { type: 'status' }
  | { type: 'connect'; code: string }
  | { type: 'disconnect' }
  | { type: 'start'; host: string }
  | { type: 'resume'; url: string }
  | { type: 'applied'; url: string }
  | { type: 'answer'; url: string; question: string }

export type Reply<T> = { ok: true; data: T } | { ok: false; code: string }

export type Status = { connected: boolean; usage: Usage | null }
export type Start = ProfileResponse & { usage: Usage }

export type Send = <T>(request: Request) => Promise<Reply<T>>

export type Resume = ResumeResponse

export type Applied = AppliedResponse
export type Answer = AnswerResponse
