import { FeatureSection, Pill, PreviewCard } from './Feature'

const JOBS = [
  {
    initial: 'B',
    title: 'Accountant',
    meta: 'Baraka Foods · Nairobi · KES 150,000 a month',
    tone: 'good',
    label: 'Strong match',
  },
  {
    initial: 'U',
    title: 'Registered Nurse',
    meta: 'Uzima Hospital · Mombasa',
    tone: 'good',
    label: 'Strong match',
  },
  {
    initial: 'K',
    title: 'Customer Support Agent',
    meta: 'Kite Travel · Remote, Africa · found on 2 sites',
    tone: 'info',
    label: 'Good match',
  },
  {
    initial: 'S',
    title: 'Sales Representative',
    meta: 'Savanna Solar · Kisumu',
    tone: 'neutral',
    label: 'Worth a look',
  },
] as const

export function Discover() {
  return (
    <FeatureSection
      id="features"
      eyebrow="Find"
      title="Jobs that match you, every day."
      body="Jobmigo searches job sites for roles that match your experience and what you want, in Kenya, across Africa and remote. You get one short list each day."
      points={[
        'A daily search you can also run yourself',
        'The same job from two sites shown once',
        'Found a job elsewhere? Paste the link',
      ]}
    >
      <PreviewCard title="Jobs for you today">
        <ul className="flex flex-col divide-y divide-border">
          {JOBS.map((job) => (
            <li key={job.title} className="flex items-center gap-3 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-soft font-extrabold text-accent-soft-ink">
                {job.initial}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{job.title}</span>
                <span className="block text-xs text-muted">{job.meta}</span>
              </span>
              <Pill tone={job.tone}>{job.label}</Pill>
            </li>
          ))}
        </ul>
      </PreviewCard>
    </FeatureSection>
  )
}

export function Evaluate() {
  const rows = [
    {
      mark: '✓ Met',
      tone: 'good',
      req: 'Three years in accounts',
      evidence: 'Accounts Assistant, 2021 to 2024 (your CV)',
    },
    {
      mark: '✓ Met',
      tone: 'good',
      req: 'Monthly management accounts',
      evidence: 'Prepared monthly accounts for two branches (your CV)',
    },
    {
      mark: '✕ Gap',
      tone: 'bad',
      req: 'SAP experience',
      evidence: 'Nothing in your profile yet',
    },
  ] as const
  return (
    <FeatureSection
      flip
      eyebrow="Check"
      title="An honest look at how you fit."
      body="See why a job suits you or not. Each requirement is matched to a line in your own CV, and the gaps are named plainly."
      points={[
        'A clear verdict, never a made-up percentage',
        'Every point shows where it came from',
        'Weak fit? We say so before you spend time',
      ]}
    >
      <PreviewCard
        title="Accountant"
        note="Every verdict points to a line in your CV or the posting."
      >
        <div className="flex items-center gap-2">
          <Pill tone="good">Strong fit</Pill>
          <span className="text-sm text-muted">
            6 of 7 must-haves evidenced
          </span>
        </div>
        <ul className="flex flex-col divide-y divide-border">
          {rows.map((row) => (
            <li
              key={row.req}
              className="flex flex-wrap items-start gap-x-3 gap-y-1 py-3"
            >
              <Pill tone={row.tone}>{row.mark}</Pill>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{row.req}</span>
                <span className="block text-xs text-muted">{row.evidence}</span>
              </span>
            </li>
          ))}
        </ul>
      </PreviewCard>
    </FeatureSection>
  )
}

export function Prepare() {
  const claims = [
    { text: 'Prepared monthly accounts', tone: 'good', label: 'Verified' },
    { text: 'Cut month-end close time', tone: 'info', label: 'Reworded' },
    { text: 'Led a statutory audit', tone: 'warn', label: 'Confirm it' },
  ] as const
  return (
    <FeatureSection
      eyebrow="Apply"
      title="A CV and cover letter for each job."
      body="Both are written for the job from facts you have confirmed, and every line is checked. Then find someone at the company to write to, and keep track of where each application stands."
      points={[
        'Nothing invented: new claims wait for your yes',
        'Download as PDF or Word',
        'A drafted message to a real person at the company',
      ]}
    >
      <PreviewCard
        title="Your CV for this job · fact check"
        note="Anything not in your profile is flagged for you."
      >
        <ul className="flex flex-col divide-y divide-border">
          {claims.map((claim) => (
            <li
              key={claim.text}
              className="flex items-center justify-between gap-3 py-3"
            >
              <span className="text-sm font-bold">{claim.text}</span>
              <Pill tone={claim.tone}>{claim.label}</Pill>
            </li>
          ))}
        </ul>
      </PreviewCard>
    </FeatureSection>
  )
}
