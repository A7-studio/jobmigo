import { build } from 'esbuild'
import { makeManifest } from './manifest.mjs'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'

const base = (process.env.JOBMIGO_URL ?? 'http://localhost:3000').replace(
  /\/$/,
  '',
)
if (import.meta.url === `file://${process.argv[1]}`) {
  rmSync('dist', { recursive: true, force: true })
  mkdirSync('dist')
  await build({
    entryPoints: ['src/background.ts', 'src/content.ts', 'src/popup.ts'],
    outdir: 'dist',
    bundle: true,
    format: 'esm',
    target: 'chrome120',
    minify: false,
    define: { JOBMIGO_URL: JSON.stringify(base) },
  })
  cpSync('popup.html', 'dist/popup.html')
  cpSync('icons', 'dist/icons', { recursive: true })
  writeFileSync(
    'dist/manifest.json',
    JSON.stringify(makeManifest(base), null, 2),
  )
  console.log(`Built for ${base}`)
}
