import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { adminPagesFor } from '#/lib/admin-pages'
import { getMe } from '#/lib/auth.functions'

export const Route = createFileRoute('/_app/admin/')({
  beforeLoad: async () => {
    const result = await getMe()
    const pages = result.ok ? adminPagesFor(result.me) : []
    // For anyone who is not staff this page does not exist.
    if (pages.length === 0) throw notFound()
    return { pages }
  },
  head: () => ({ meta: [{ title: 'Admin | Jobmigo' }] }),
  component: AdminPage,
})

function AdminPage() {
  const { pages } = Route.useRouteContext()
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Admin
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          The staff pages your account can open.
        </p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2">
        {pages.map((page) => (
          <li key={page.to}>
            <Link
              to={page.to}
              className="block h-full rounded-2xl border border-border bg-surface p-5 hover:border-ink"
            >
              <span className="block font-display text-lg font-bold text-ink">
                {page.title}
              </span>
              <span className="mt-1 block text-sm text-muted">
                {page.about}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
