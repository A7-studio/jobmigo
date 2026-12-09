// deploy/setup-env.sh answered through stdin, writing to a throwaway file.
import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, '../../deploy/setup-env.sh')
const DEPLOY = join(import.meta.dirname, '../../deploy/deploy.sh')

let dir = ''
let file = ''

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'setup-env-'))
  file = join(dir, '.env.production')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const setup = (answers: string[]) =>
  spawnSync('bash', [SCRIPT], {
    input: answers.map((a) => `${a}\n`).join(''),
    env: { ...process.env, ENV_FILE: file },
    encoding: 'utf8',
  })

const value = (key: string) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .find((line) => line.startsWith(`${key}=`))
    ?.slice(key.length + 1)

const FIRST_RUN = [
  'example.com',
  're_secretmailkey',
  '', // send from
  '', // contact
  '', // Google ID
  '', // Google secret
  'deepseek/model-a',
  'deepseek/model-b',
  'sk-secretmodelkey',
  'https://acc.r2.cloudflarestorage.com',
  'cvs',
  'storage-id',
  'storage-secret',
  '', // Paystack
  '', // SerpApi
  '', // backup destination
  '', // backup key
  'https://key@sentry.example/1',
  '', // browser errors
  '', // PostHog
]

describe('setup-env.sh', () => {
  it('writes a private file that deploy.sh accepts, without showing keys', () => {
    const run = setup(FIRST_RUN)
    expect(run.status, run.stderr).toBe(0)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(value('BETTER_AUTH_URL')).toBe('https://example.com')
    expect(value('MAIL_FROM')).toBe('Jobmigo <hello@example.com>')
    expect(value('DEEPSEEK_API_KEY')).toBe('sk-secretmodelkey')
    expect(value('SENTRY_DSN')).toBe('https://key@sentry.example/1')
    expect(value('POSTGRES_PASSWORD')).toMatch(/^[0-9a-f]{48}$/)
    expect(value('ENGINE_TOKEN')).toMatch(/^[0-9a-f]{64}$/)
    const shown = run.stdout + run.stderr
    for (const secret of [
      're_secretmailkey',
      'sk-secretmodelkey',
      'storage-secret',
      value('POSTGRES_PASSWORD')!,
    ]) {
      expect(shown).not.toContain(secret)
    }
    const deploy = spawnSync('bash', [DEPLOY, '--dry-run'], {
      env: { ...process.env, ENV_FILE: file },
      encoding: 'utf8',
    })
    expect(deploy.status, deploy.stderr).toBe(0)
  })

  it('keeps values and secrets when run again', () => {
    expect(setup(FIRST_RUN).status).toBe(0)
    appendFileSync(file, 'PRE_DEPLOY_BACKUP=true\n')
    const before = readFileSync(file, 'utf8').split('\n').sort()
    const run = setup(Array(FIRST_RUN.length).fill(''))
    expect(run.status, run.stderr).toBe(0)
    expect(readFileSync(file, 'utf8').split('\n').sort()).toEqual(before)
  })

  it('refuses a Paystack test key on the live site', () => {
    const answers = [...FIRST_RUN]
    answers.splice(13, 1, 'sk_test_abc', '')
    const run = setup(answers)
    expect(run.status, run.stderr).toBe(0)
    expect(run.stdout).toContain('That is a test key')
    expect(value('PAYSTACK_SECRET_KEY')).toBeFalsy()
  })

  it('saves nothing when the input stops halfway', () => {
    expect(setup(['example.com']).status).not.toBe(0)
    expect(existsSync(file)).toBe(false)
  })
})
