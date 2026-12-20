// Builds the package sent to the Chrome Web Store: the live site address, then a zip of dist.
// Usage: JOBMIGO_URL=https://usejobmigo.com npm run release
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'

const base = process.env.JOBMIGO_URL
if (!base?.startsWith('https://')) {
  console.error(
    'Set JOBMIGO_URL to the live https address, e.g. https://usejobmigo.com',
  )
  process.exit(1)
}
execFileSync('node', ['build.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, APPLY_QUEUE: '' }, // the store build never has the queue
})
const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'))
const out = `jobmigo-extension-${version}.zip`
rmSync(out, { force: true })
execFileSync('zip', ['-r', '-X', `../${out}`, '.'], {
  cwd: 'dist',
  stdio: 'inherit',
})
console.log(`Wrote ${out}`)
