import { Link, Outlet, createFileRoute } from '@tanstack/react-router'
import { adminPagesFor } from '#/lib/admin-pages'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin')({
  component: AdminLayout,
})

const TAB =
  'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-bold text-muted hover:text-ink'
const ACTIVE = 'bg-ink text-surface hover:text-surface'

/** Every staff page gets the same row of tabs, so moving between them is one click. */
function AdminLayout() {
  const me = useMe()
  const pages = me.data?.ok ? adminPagesFor(me.data.me) : []
  return (
    <div className="flex flex-col gap-5">
      {pages.length > 0 ? (
        <nav aria-label="Admin" className="-mx-4 overflow-x-auto px-4">
          <ul className="mx-auto flex w-full max-w-[1100px] gap-1">
            <li>
              <Link
                to="/admin"
                activeOptions={{ exact: true }}
                className={TAB}
                activeProps={{ className: ACTIVE, 'aria-current': 'page' }}
              >
                Today
              </Link>
            </li>
            {pages.map((page) => (
              <li key={page.to}>
                <Link
                  to={page.to}
                  className={TAB}
                  activeProps={{ className: ACTIVE, 'aria-current': 'page' }}
                >
                  {page.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <Outlet />
    </div>
  )
}
