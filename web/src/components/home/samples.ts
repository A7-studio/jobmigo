/** Made-up jobs for the homepage previews, across kinds of work. None is a real posting. */

export type Sample = {
  initial: string
  title: string
  place: string
  checks: { text: string; note: string; label: string }[]
  met: number
  total: number
  gap: { text: string; note: string }
  claims: { text: string; tone: 'good' | 'info' | 'warn'; label: string }[]
}

export const SAMPLES: Sample[] = [
  {
    initial: 'B',
    title: 'Accountant',
    place: 'Baraka Foods · Nairobi',
    checks: [
      { text: 'Matches your target role', note: 'Accountant', label: 'Match' },
      { text: 'Salary listed', note: 'KES 150,000 a month', label: 'Listed' },
      { text: 'Open where you live', note: 'Nairobi, on site', label: 'Clear' },
    ],
    met: 6,
    total: 7,
    gap: { text: 'SAP experience', note: 'Nothing in your profile yet' },
    claims: [
      { text: 'Prepared monthly accounts', tone: 'good', label: 'Verified' },
      { text: 'Cut month-end close time', tone: 'info', label: 'Reworded' },
      { text: 'Led a statutory audit', tone: 'warn', label: 'Confirm it' },
    ],
  },
  {
    initial: 'U',
    title: 'Registered Nurse',
    place: 'Uzima Hospital · Mombasa',
    checks: [
      { text: 'Matches your target role', note: 'Nurse', label: 'Match' },
      { text: 'Salary listed', note: 'KES 95,000 a month', label: 'Listed' },
      { text: 'Open where you live', note: 'Mombasa, on site', label: 'Clear' },
    ],
    met: 5,
    total: 6,
    gap: {
      text: 'Critical care training',
      note: 'Nothing in your profile yet',
    },
    claims: [
      {
        text: 'Licensed and in good standing',
        tone: 'good',
        label: 'Verified',
      },
      { text: 'Cared for a 12-bed ward', tone: 'info', label: 'Reworded' },
      { text: 'Trained new nurses', tone: 'warn', label: 'Confirm it' },
    ],
  },
  {
    initial: 'K',
    title: 'Customer Support Agent',
    place: 'Kite Travel · Remote, Africa',
    checks: [
      { text: 'Matches your target role', note: 'Support', label: 'Match' },
      { text: 'Salary listed', note: 'USD 900 a month', label: 'Listed' },
      { text: 'Open where you live', note: 'Remote, Africa', label: 'Clear' },
    ],
    met: 5,
    total: 6,
    gap: { text: 'French speaker', note: 'Nothing in your profile yet' },
    claims: [
      { text: 'Answered 60 chats a day', tone: 'good', label: 'Verified' },
      { text: 'Raised satisfaction scores', tone: 'info', label: 'Reworded' },
      { text: 'Managed a small team', tone: 'warn', label: 'Confirm it' },
    ],
  },
  {
    initial: 'L',
    title: 'Software Engineer',
    place: 'Lumen Health · Remote',
    checks: [
      { text: 'Matches your target role', note: 'Engineer', label: 'Match' },
      { text: 'Salary listed', note: 'USD 3,500 a month', label: 'Listed' },
      {
        text: 'Open where you live',
        note: 'Remote, worldwide',
        label: 'Clear',
      },
    ],
    met: 6,
    total: 7,
    gap: { text: 'Native iOS (Swift)', note: 'Nothing in your profile yet' },
    claims: [
      { text: 'Led a team of four', tone: 'good', label: 'Verified' },
      { text: 'Built offline sync', tone: 'info', label: 'Reworded' },
      {
        text: 'Worked in a regulated field',
        tone: 'warn',
        label: 'Confirm it',
      },
    ],
  },
]
