import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ADMIN_PAGES, adminPagesFor } from '#/lib/admin-pages'
import { ROLE_PERMISSIONS } from '#/server/permissions'

const titles = (role: string) =>
  adminPagesFor({ staff: { permissions: [...ROLE_PERMISSIONS[role]] } }).map(
    (page) => page.title,
  )

describe('the admin page', () => {
  it('lists nothing for someone who is not staff', () => {
    expect(adminPagesFor({ staff: null })).toEqual([])
    expect(adminPagesFor({})).toEqual([])
  })

  it('lists every page for the owner, and only the owner sees the queue', () => {
    expect(titles('owner')).toHaveLength(ADMIN_PAGES.length)
    expect(titles('admin')).not.toContain('Apply queue')
    expect(titles('support')).toEqual([
      'People',
      'Support',
      'AI cost and quality',
    ])
  })

  it('has every staff page, with the permission that page checks', () => {
    const dir = new URL('../src/routes/_app/', import.meta.url)
    const files = readdirSync(dir).filter(
      (name) =>
        name.startsWith('admin.') &&
        name !== 'admin.index.tsx' &&
        // The tab row every admin page shares, not a page of its own.
        name !== 'admin.tsx',
    )
    const listed = ADMIN_PAGES.filter((page) => page.to !== '/apply')
    expect(listed.map((page) => page.to).sort()).toEqual(
      files.map((name) => `/admin/${name.slice(6).replace('.tsx', '')}`).sort(),
    )
    for (const page of listed) {
      const file = new URL(`admin.${page.to.slice(7)}.tsx`, dir)
      expect(readFileSync(file, 'utf8')).toContain(`includes('${page.needs}')`)
    }
  })
})
