import { TIER_LABELS } from '#/lib/ai-training'
import type { TierFunnel } from '#/lib/ai-training-stages'

const HEAD =
  'px-2 py-2 text-xs font-bold text-faint [&:not(:first-child)]:text-right'
const CELL = 'px-2 py-2 text-right tabular-nums text-ink'

/** Where the platforms of each tier get to, so the hours go where they pay off. */
export function TierTable({ rows }: { rows: TierFunnel[] }) {
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <caption className="sr-only">AI training platforms by tier</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className={`${HEAD} text-left`}>
                Tier
              </th>
              <th scope="col" className={HEAD}>
                Tracked
              </th>
              <th scope="col" className={HEAD}>
                Applied
              </th>
              <th scope="col" className={HEAD}>
                Assessed
              </th>
              <th scope="col" className={HEAD}>
                Passed
              </th>
              <th scope="col" className={HEAD}>
                Working
              </th>
              <th scope="col" className={HEAD}>
                Pass rate
              </th>
              <th scope="col" className={HEAD}>
                Days to reply
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.tier ?? 'none'}
                className="border-b border-border last:border-0"
              >
                <th scope="row" className="px-2 py-2 text-left text-ink">
                  {r.tier ? TIER_LABELS[r.tier] : 'No tier'}
                </th>
                <td className={CELL}>{r.tracked}</td>
                <td className={CELL}>{r.applied}</td>
                <td className={CELL}>{r.assessed}</td>
                <td className={CELL}>{r.passed}</td>
                <td className={CELL}>{r.working}</td>
                <td className={CELL}>
                  {r.passRate === null ? '–' : `${r.passRate}%`}
                </td>
                <td className={CELL}>{r.replyDays ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted">
        Assessed means they sent an assessment or an interview. Pass rate counts
        only those decided. Days to reply is the middle value, counted from
        replies you record from now on.
      </p>
    </>
  )
}
