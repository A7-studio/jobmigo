/** Questions people ask before paying. Each answer is true of the product as built. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: 'Is Jobmigo free?',
    a: 'You can try it free with your own CV and no account. A free account keeps a daily list of matching jobs, and each month gives 2 fit checks and one CV and cover letter to download. A pass gives you a bigger allowance.',
  },
  {
    q: 'How do passes work?',
    a: 'You pay once: for 30 days in Kenya shillings, or for 7, 30 or 90 days in US dollars. One pass runs at a time. Nothing renews on its own and nothing is charged again. When a pass ends you go back to the free plan, and everything you made stays yours.',
  },
  {
    q: 'How can I pay?',
    a: 'In Kenya shillings by M-Pesa or other mobile money, or in US dollars by card. Paystack takes the payment, so we never see your card details or M-Pesa PIN. Prices include taxes.',
  },
  {
    q: 'What if something goes wrong with a payment?',
    a: 'If you paid and your pass did not start, write to us with the payment reference from your receipt and we will fix it or refund you. See the refund policy for the details.',
  },
  {
    q: 'Will Jobmigo apply to jobs for me?',
    a: 'No. It finds jobs, shows honestly how well you fit, and writes a CV and cover letter from facts you confirmed. You read everything and send it yourself. Nothing is ever sent for you.',
  },
  {
    q: 'Do you guarantee an interview or a job?',
    a: 'No, and nobody honestly can. Employers decide who they hire. Jobmigo helps you spend your effort on jobs that fit and present yourself clearly.',
  },
  {
    q: 'Where do the jobs come from?',
    a: 'From public job feeds and company job boards, with the link back to the original posting where you apply. We favour jobs in your own town and country first, then your region, then remote roles open to you.',
  },
  {
    q: 'Is my CV private?',
    a: 'Yes. Only you can open it. When you ask us to read it or write with it, the text goes to our AI provider for that task only. The privacy notice explains who handles what.',
  },
  {
    q: 'Can the AI make mistakes?',
    a: 'Yes. That is why every claim in a CV or letter is checked against facts you confirmed, and anything we cannot trace is flagged for you to fix. Please read everything before you send it.',
  },
]

/** The questions as a list that opens and closes without any script. */
export function FaqList({ items = FAQ }: { items?: typeof FAQ }) {
  return (
    <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface">
      {items.map((item) => (
        <details key={item.q} className="group px-5 py-1">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 text-base font-bold text-ink [&::-webkit-details-marker]:hidden">
            {item.q}
            <span
              aria-hidden="true"
              className="text-xl text-accent-strong transition-transform group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <p className="pb-4 text-base leading-relaxed text-body">{item.a}</p>
        </details>
      ))}
    </div>
  )
}
