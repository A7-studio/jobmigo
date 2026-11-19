import { captureError } from './alerts'
import { logger } from './logger'

export type ErrorResult = { status: number; code: string; message: string }

export class DomainError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'DomainError'
    this.status = status
    this.code = code
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = 'Sign in to continue.') {
    super(401, 'unauthorized', message)
  }
}

export class PermissionDeniedError extends DomainError {
  constructor(message = 'You do not have access to this.') {
    super(403, 'forbidden', message)
  }
}

export class NotFoundError extends DomainError {
  constructor(message = 'Not found.') {
    super(404, 'not_found', message)
  }
}

export class ConflictError extends DomainError {
  constructor(message: string) {
    super(409, 'conflict', message)
  }
}

export class CvTooLargeError extends DomainError {
  constructor(message = 'This file is too large. The limit is 5 MB.') {
    super(413, 'cv_too_large', message)
  }
}

export class ValidationFailedError extends DomainError {
  constructor(message = 'The data is not valid.') {
    super(422, 'validation_failed', message)
  }
}

export class EngineNotConfiguredError extends DomainError {
  constructor(message: string) {
    super(503, 'engine_not_configured', message)
  }
}

export class EngineUnavailableError extends DomainError {
  constructor(message = 'The AI service is unavailable. Try again shortly.') {
    super(502, 'engine_unavailable', message)
  }
}

/** Map any thrown value to the stable `{ code, message }` shape. */
export function toResult(error: unknown): ErrorResult {
  if (error instanceof DomainError) {
    return { status: error.status, code: error.code, message: error.message }
  }
  captureError(error)
  logger.error('unhandled error', {
    error: error instanceof Error ? error.name : typeof error,
  })
  return {
    status: 500,
    code: 'internal_error',
    message: 'Something went wrong.',
  }
}

export class TooManyRequestsError extends DomainError {
  constructor(message = 'Too many requests. Try again later.') {
    super(429, 'too_many_requests', message)
  }
}
