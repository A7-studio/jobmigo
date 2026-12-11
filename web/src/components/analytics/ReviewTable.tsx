import type { ReviewRow } from '#/lib/analytics-view'

/** Results of applications for each group, with what to do next under each. */
export function ReviewTable({
  title,
  rows,
}: {
  title: string
  rows: ReviewRow[]
}) {
  if (rows.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-sm font-bold text-ink">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead>
            <tr className="text-xs text-faint">
              <th scope="col" className="py-1 pr-3 font-bold">
                Group
              </th>
              <th scope="col" className="py-1 pr-3 font-bold">
                Applied
              </th>
              <th scope="col" className="py-1 pr-3 font-bold">
                Messaged
              </th>
              <th scope="col" className="py-1 pr-3 font-bold">
                Replied
              </th>
              <th scope="col" className="py-1 pr-3 font-bold">
                Interviews
              </th>
              <th scope="col" className="py-1 font-bold">
                Offers
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.group} className="border-t border-border align-top">
                <th scope="row" className="py-2 pr-3 font-bold text-ink">
                  {row.label}
                </th>
                <td className="py-2 pr-3 text-ink">{row.applied}</td>
                <td className="py-2 pr-3 text-ink">{row.messaged}</td>
                <td className="py-2 pr-3 text-ink">
                  {row.replied} ({row.percent}%)
                </td>
                <td className="py-2 pr-3 text-ink">{row.interviews}</td>
                <td className="py-2 text-ink">{row.offers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
        {rows
          .filter((row) => row.hint)
          .map((row) => (
            <li key={row.group}>
              <span className="font-bold text-ink">{row.label}:</span>{' '}
              {row.hint}
            </li>
          ))}
      </ul>
    </div>
  )
}
