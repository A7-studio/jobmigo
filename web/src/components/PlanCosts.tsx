import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getPlanCost } from '#/lib/admin-api'
import { usd, workflowName } from '#/lib/admin-view'

const CARD = 'rounded-2xl border border-border bg-surface p-5'
const TH = 'px-3 py-2 text-left text-xs font-bold uppercase text-faint'
const TD = 'px-3 py-2 align-top text-sm text-ink'
const FIELD =
  'min-h-11 w-28 rounded-lg border border-border bg-surface px-3 text-sm'

/** Whole numbers only; anything else is treated as not entered. */
const num = (text: string) => {
  const n = Number(text)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** What a full month on each plan costs, and whether a price covers it. */
export function PlanCosts({ days }: { days: number }) {
  const [price, setPrice] = useState('599')
  const [rate, setRate] = useState('129')
  const [fee, setFee] = useState('2.9')
  const [share, setShare] = useState('30')

  const report = useQuery({
    queryKey: ['plan-cost', days],
    retry: false,
    queryFn: async () => {
      const result = await getPlanCost(days)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
  })
  const data = report.data
  if (report.isPending || report.isError || !data) return null

  const pro = data.plans.find((p) => p.plan === 'pro')
  const full = pro?.fullMonthUsd ? Number(pro.fullMonthUsd) : null
  const kes = num(price)
  const perUsd = num(rate)
  const feePct = Number(fee)
  const sharePct = num(share)
  const ready =
    kes !== null &&
    perUsd !== null &&
    sharePct !== null &&
    Number.isFinite(feePct)
  const net = ready ? (kes / perUsd) * (1 - feePct / 100) : null
  const budget =
    net !== null && sharePct !== null ? net * (sharePct / 100) : null

  return (
    <section aria-labelledby="plans" className={CARD}>
      <h2 id="plans" className="font-display text-lg font-bold text-ink">
        What a full month costs on each plan
      </h2>
      {!data.configured ? (
        <p className="mt-1 text-sm text-muted">
          Set <code>AI_COMPARE_PRICE</code> in <code>.env</code> (input and
          output dollars per million tokens, for example <code>3,15</code>) to
          price this. The models in use today may be free, so their own cost
          says nothing about a paid launch.
        </p>
      ) : (
        <p className="mt-1 text-[13px] text-muted">
          If someone used every call their plan allows, priced at {data.label}{' '}
          with the average tokens per call seen so far. Work with no calls yet
          uses the overall average.
        </p>
      )}
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {data.plans.map((plan) => (
          <div key={plan.plan}>
            <p className="font-bold text-ink">
              {plan.plan === 'pro'
                ? 'Pro'
                : plan.plan === 'week'
                  ? '7-day pass'
                  : 'Free'}
              : {usd(plan.fullMonthUsd)} a month at the limit
            </p>
            <div className="overflow-x-auto">
              <table className="mt-1 w-full">
                <thead>
                  <tr>
                    <th className={TH}>Work</th>
                    <th className={TH}>Calls</th>
                    <th className={TH}>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.workflows.map((w) => (
                    <tr key={w.workflow}>
                      <td className={TD}>
                        {workflowName(w.workflow)}
                        {w.sampled ? '' : ' *'}
                      </td>
                      <td className={TD}>{w.allowance}</td>
                      <td className={TD}>{usd(w.costUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-faint">* No calls of this kind yet.</p>

      <h3 className="mt-5 font-display text-base font-bold text-ink">
        Does a price cover it?
      </h3>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        {[
          ['Price (KES)', price, setPrice],
          ['KES per USD', rate, setRate],
          ['Payment fee %', fee, setFee],
          ['AI share of income %', share, setShare],
        ].map(([label, value, set]) => (
          <label key={label as string} className="text-xs font-bold text-muted">
            {label as string}
            <input
              inputMode="decimal"
              className={`${FIELD} mt-1 block font-normal text-ink`}
              value={value as string}
              onChange={(event) =>
                (set as (v: string) => void)(event.target.value)
              }
            />
          </label>
        ))}
      </div>
      {budget !== null && net !== null ? (
        <p className="mt-3 text-sm text-ink">
          After the payment fee you keep {usd(String(net))}. The AI may use{' '}
          {usd(String(budget))} of it.{' '}
          {full === null
            ? 'Set a comparison price to see whether the Pro limit fits.'
            : full <= budget
              ? `The Pro limit costs ${usd(String(full))} at the most, so it fits.`
              : `The Pro limit costs ${usd(String(full))} at the most, which is over. Lower the allowance, raise the price, or accept a thinner margin for heavy users.`}
        </p>
      ) : (
        <p className="mt-3 text-sm text-muted">Enter all four numbers.</p>
      )}

      <h3 className="mt-5 font-display text-base font-bold text-ink">
        Each person so far
      </h3>
      <p className="text-[13px] text-muted">
        {data.activePeople} active in this window
        {data.avgCallsPerPerson
          ? `, about ${data.avgCallsPerPerson} calls each`
          : ''}
        {data.avgCostPerPersonUsd
          ? `, about ${usd(data.avgCostPerPersonUsd)} each at ${data.label}`
          : ''}
        .
      </p>
      <div className="overflow-x-auto">
        <table className="mt-1 w-full">
          <thead>
            <tr>
              <th className={TH}>Person</th>
              <th className={TH}>Calls</th>
              <th className={TH}>Cost at {data.label}</th>
            </tr>
          </thead>
          <tbody>
            {data.people.map((p) => (
              <tr key={p.person}>
                <td className={TD}>{p.person}</td>
                <td className={TD}>{p.calls}</td>
                <td className={TD}>{usd(p.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
