/** Every staff page and the permission it needs. Must match the check in the page itself. */
export const ADMIN_PAGES = [
  {
    to: '/admin/people',
    title: 'People',
    about: 'Find someone, see their payments and fix a payment.',
    needs: 'users.read',
  },
  {
    to: '/admin/passes',
    title: 'Passes',
    about: 'Give someone a pass, or end one.',
    needs: 'users.write',
  },
  {
    to: '/admin/support',
    title: 'Support',
    about: 'Read and answer messages.',
    needs: 'tickets.read',
  },
  {
    to: '/admin/analytics',
    title: 'Analytics',
    about: 'How your job search and AI training are going.',
    needs: 'jobs.write',
  },
  {
    to: '/admin/ai',
    title: 'AI cost and quality',
    about: 'What the AI calls cost and how well they went.',
    needs: 'overview.read',
  },
  {
    to: '/admin/ai-training',
    title: 'AI training tracker',
    about: 'AI training platforms and where each one stands.',
    needs: 'jobs.write',
  },
  {
    to: '/admin/sign-up-kit',
    title: 'Sign-up kit',
    about: 'Your standard answers for AI training sign-ups, ready to copy.',
    needs: 'jobs.write',
  },
  {
    to: '/admin/telegram',
    title: 'Telegram jobs',
    about: 'Search Telegram channels for jobs and save them.',
    needs: 'jobs.write',
  },
  {
    to: '/apply',
    title: 'Apply queue',
    about: 'Apply to your ready jobs one by one.',
    needs: 'apply_queue.use',
  },
] as const

/** The staff pages this person may open; none for anyone who is not staff. */
export const adminPagesFor = (me: {
  staff?: { permissions: string[] } | null
}) => ADMIN_PAGES.filter((page) => me.staff?.permissions.includes(page.needs))
