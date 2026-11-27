// deploy/deploy.sh against a throwaway repository, with stand-ins for docker and sleep.
import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, '../../deploy/deploy.sh')

// The first FAILED_RELOADS reloads fail, as they do while Caddy is still starting.
const DOCKER = `#!/usr/bin/env bash
case "$*" in
  *"caddy reload"*)
    echo x >> "$STATE/reloads"
    if [ "$(wc -l < "$STATE/reloads")" -le "$FAILED_RELOADS" ]; then
      echo "dial tcp [::1]:2019: connection refused" >&2
      exit 1
    fi ;;
  *" ps -q "*) echo some-container ;;
  inspect*) echo healthy ;;
esac
`

let dir = ''

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** A server checkout one commit behind its origin. */
function server() {
  dir = mkdtempSync(join(tmpdir(), 'deploy-'))
  const [origin, checkout, bin, state] = [
    'origin',
    'checkout',
    'bin',
    'state',
  ].map((name) => join(dir, name))
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args],
      { cwd, encoding: 'utf8' },
    ).trim()
  mkdirSync(join(origin, 'deploy'), { recursive: true })
  mkdirSync(bin)
  mkdirSync(state)
  copyFileSync(SCRIPT, join(origin, 'deploy/deploy.sh'))
  writeFileSync(join(origin, '.gitignore'), 'deploy/.*-commit\n')
  git(origin, 'init', '-q', '-b', 'main')
  git(origin, 'add', '-A')
  git(origin, 'commit', '-q', '-m', 'one')
  git(dir, 'clone', '-q', origin, checkout)
  const before = git(checkout, 'rev-parse', 'HEAD')
  git(origin, 'commit', '-q', '--allow-empty', '-m', 'two')

  writeFileSync(join(bin, 'docker'), DOCKER)
  writeFileSync(join(bin, 'sleep'), '#!/bin/sh\n')
  chmodSync(join(bin, 'docker'), 0o755)
  chmodSync(join(bin, 'sleep'), 0o755)
  const settings = join(dir, 'settings')
  writeFileSync(
    settings,
    `POSTGRES_PASSWORD=test\nENGINE_TOKEN=${'t'.repeat(32)}\n`,
  )

  const deploy = (failedReloads: number) => {
    const done = spawnSync('bash', [join(checkout, 'deploy/deploy.sh')], {
      encoding: 'utf8',
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        ENV_FILE: settings,
        STATE: state,
        FAILED_RELOADS: String(failedReloads),
      },
    })
    return { code: done.status, out: done.stdout + done.stderr }
  }
  return {
    deploy,
    before,
    latest: git(origin, 'rev-parse', 'HEAD'),
    head: () => git(checkout, 'rev-parse', 'HEAD'),
    reloads: () =>
      readFileSync(join(state, 'reloads'), 'utf8').trim().split('\n').length,
  }
}

describe('deploy.sh', () => {
  it('waits for a Caddy that is still starting and keeps the new version', () => {
    const run = server()
    const result = run.deploy(3)
    expect(result.out).toContain(`deployed commit ${run.latest}`)
    expect(result.code).toBe(0)
    expect(run.head()).toBe(run.latest)
    expect(run.reloads()).toBe(4)
  })

  it('goes back to the previous commit when Caddy never accepts the new one', () => {
    const run = server()
    // Every try of the new version fails; the restored one reloads at once.
    const result = run.deploy(15)
    expect(result.out).toContain('after 15 tries')
    expect(result.out).toContain('connection refused')
    expect(result.out).toContain('previous version is running again')
    expect(result.code).toBe(1)
    expect(run.head()).toBe(run.before)
  })
})
