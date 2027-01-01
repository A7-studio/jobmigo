/** A made-up CV and three made-up jobs, to show one CV written three ways. */

/** The same four facts are used every time. Each is [before, the words a job asks for, after]. */
export const FACTS = {
  close: ['Closed ', 'monthly accounts', ' for two branches in QuickBooks'],
  pay: ['Ran ', 'payroll for 48 staff', ' and filed PAYE, NSSF and SHA'],
  donor: ['Reported on a ', 'donor-funded budget', ' every quarter'],
  bank: ['Reconciled ', 'bank and supplier accounts', ' each week'],
} as const

export type Fact = keyof typeof FACTS

export type SampleJob = {
  title: string
  company: string
  /** The CV's opening line for this job. It says only what the facts say. */
  summary: string
  /** Every fact, the most useful to this job first. */
  order: readonly Fact[]
  /** The facts this job asks for. */
  asked: readonly Fact[]
  /** What the job asks for that is not in the CV. */
  gap: string
}

export const SAMPLE_JOBS: readonly SampleJob[] = [
  {
    title: 'Accountant',
    company: 'Baraka Foods',
    summary:
      'Accountant who closes monthly accounts and keeps bank and supplier records straight',
    order: ['close', 'bank', 'pay', 'donor'],
    asked: ['close', 'bank'],
    gap: 'They also ask for SAP. It is not in this CV, so we did not add it.',
  },
  {
    title: 'Payroll Officer',
    company: 'Kito Logistics',
    summary:
      'Payroll and accounts officer who runs payroll for 48 staff and files the statutory returns',
    order: ['pay', 'bank', 'close', 'donor'],
    asked: ['pay'],
    gap: 'Everything they must have is in this CV.',
  },
  {
    title: 'Finance Officer',
    company: 'Amani Health',
    summary:
      'Finance officer who reports on donor funds and keeps the accounts of two branches',
    order: ['donor', 'close', 'bank', 'pay'],
    asked: ['donor', 'close'],
    gap: 'They prefer a CPA. It is not in this CV, so we did not add it.',
  },
]
