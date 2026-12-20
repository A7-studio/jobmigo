// @vitest-environment node
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { buildExtension } from '../build.mjs'

async function built(queue: boolean): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'jobmigo-ext-'))
  try {
    const out = join(root, 'dist')
    await buildExtension({ base: 'https://usejobmigo.com', queue, out })
    return readdirSync(out)
      .filter((name) => /\.(js|html|json)$/.test(name))
      .map((name) => `== ${name}\n${readFileSync(join(out, name), 'utf8')}`)
      .join('\n')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const TRACE =
  /queue|bridge|thanks\*|private|apply-link|Applying to|Did you submit|next job/i

it('leaves every part of the private queue out of the normal build', async () => {
  const text = await built(false)
  expect(text).toContain('Fill this form')
  expect(text.split('\n').filter((line) => TRACE.test(line))).toEqual([])
})

it('has the queue in the private build', async () => {
  const text = await built(true)
  expect(text).toContain('== bridge.js')
  expect(text).toContain('queue-start')
  expect(text).toContain('id="queue"')
})
