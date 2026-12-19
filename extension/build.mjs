import { build } from 'esbuild'
import { makeManifest } from './manifest.mjs'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

/**
 * @param {{ base: string, queue: boolean, out: string }} options `queue` makes the private
 * build with the apply queue; without it none of the queue's code is in the output.
 */
export async function buildExtension({ base, queue, out }) {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out)
  await build({
    entryPoints: [
      'src/background.ts',
      'src/content.ts',
      'src/popup.ts',
      ...(queue ? ['src/bridge.ts'] : []),
    ].map(here),
    outdir: out,
    bundle: true,
    format: 'esm',
    target: 'chrome120',
    // Readable for the store's reviewers, but with switched-off code removed.
    minifySyntax: true,
    define: {
      JOBMIGO_URL: JSON.stringify(base),
      APPLY_QUEUE: JSON.stringify(queue),
    },
  })
  const popup = readFileSync(here('popup.html'), 'utf8')
  writeFileSync(
    `${out}/popup.html`,
    queue
      ? popup
      : popup.replace(/ *<!-- queue -->[\s\S]*?<!-- \/queue -->\n/, ''),
  )
  cpSync(here('icons'), `${out}/icons`, { recursive: true })
  writeFileSync(
    `${out}/manifest.json`,
    JSON.stringify(makeManifest(base, queue), null, 2),
  )
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const base = (process.env.JOBMIGO_URL ?? 'http://localhost:3000').replace(
    /\/$/,
    '',
  )
  // The apply queue is private: only a build that asks for it has it.
  const queue = process.env.APPLY_QUEUE === '1'
  await buildExtension({ base, queue, out: 'dist' })
  console.log(`Built for ${base}${queue ? ', with the private queue' : ''}`)
}
