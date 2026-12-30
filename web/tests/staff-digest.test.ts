import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Job } from '#/lib/jobs-api'
import { getDb } from '#/server/db/client'
import {
  aiOpportunity,
  authUser,
  emailLog,
  role,
  staffMember,
  user,
} from '#/server/db/schema'
import type { EmailMessage } from '#/server/mail'
import { runStaffDigest } from '#/server/staff-digest'
import { closeDb, resetData } from './helpers'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const db = getDb()
// 04:30 UTC is 07:30 in Nairobi.
const MORNING = new Date('2026-03-10T04:30:00Z')

async function person(subject: string, roleName?: string) {
  const email = `${subject}@example.com`
  await db.insert(authUser).values({
    id: subject,
    name: 'P',
    email,
    emailVerified: true,
    createdAt: MORNING,
    updatedAt: MORNING,
  })
  const [row] = await db
    .insert(user)
    .values({ authSubject: subject, email })
    .returning()
  const id = (row as { id: string }).id
  if (roleName) {
    const [found] = await db.select().from(role).where(eq(role.name, roleName))
    await db
      .insert(staffMember)
      .values({ userId: id, roleId: (found as { id: string }).id })
  }
  return id
}

const track = (userId: string, values: object) =>
  db.insert(aiOpportunity).values({
    userId,
    platform: 'G2i',
    status: 'applied',
    ...values,
  })

function run(options: { now?: Date; jobs?: Job[]; fail?: boolean } = {}) {
  const sent: EmailMessage[] = []
  return runStaffDigest({
    db,
    now: options.now ?? MORNING,
    jobs: async () => options.jobs ?? [],
    send: async (m) => {
      if (options.fail) return false
      sent.push(m)
      return true
    },
  }).then((count) => ({ count, sent }))
}

const followUp = {
  company: 'Acme',
  title: 'Engineer',
  status: 'saved',
  stage: 'applied',
  followUpOn: '2026-03-09',
} as Job

beforeEach(resetData)
afterAll(closeDb)

describe('the staff morning email', () => {
  it('lists what is due, once a day, for staff with the tracker only', async () => {
    const me = await person('owner', 'owner')
    const other = await person('plain')
    const support = await person('helper', 'support')
    for (const id of [me, other, support]) {
      await track(id, { nextStep: 'Take the test', nextStepOn: '2026-03-10' })
    }
    await track(me, {
      platform: '<Micro1>',
      nextStep: 'Reply',
      nextStepOn: '2026-03-01',
    })
    await track(me, { platform: 'Turing', status: 'not_applied', tier: 'B' })

    const first = await run({ jobs: [followUp] })
    expect(first.count).toBe(1)
    const message = first.sent[0]
    expect(message.to).toBe('owner@example.com')
    expect(message.subject).toBe('3 things to do today')
    expect(message.text).toContain(
      'Late (1)\n- <Micro1>: Reply (was due 1 Mar)',
    )
    expect(message.text).toContain('Due today (1)\n- G2i: Take the test')
    expect(message.text).toContain('Job follow-ups due (1)\n- Acme: Engineer')
    expect(message.text).toContain('Sign up next (1)\n- Turing: Tier B')
    expect(message.html).toContain('&lt;Micro1&gt;')
    expect(message.html).not.toContain('<Micro1>')

    expect((await run()).count).toBe(0)
    const next = await run({ now: new Date('2026-03-11T04:30:00Z') })
    expect(next.count).toBe(1)
  })

  it('waits for 7:00 Nairobi time and gives up at noon', async () => {
    const me = await person('owner', 'owner')
    await track(me, { nextStep: 'x', nextStepOn: '2026-03-10' })
    for (const at of ['2026-03-10T03:59:00Z', '2026-03-10T09:00:00Z']) {
      expect((await run({ now: new Date(at) })).count).toBe(0)
    }
    expect((await run({ now: new Date('2026-03-10T04:00:00Z') })).count).toBe(1)
  })

  it('sends nothing when there is nothing to say', async () => {
    await person('owner', 'owner')
    expect((await run()).count).toBe(0)
    expect(await db.select().from(emailLog)).toHaveLength(0)
  })

  it('tries again after a failed send', async () => {
    const me = await person('owner', 'owner')
    await track(me, { nextStep: 'x', nextStepOn: '2026-03-10' })
    expect((await run({ fail: true })).count).toBe(0)
    expect((await run()).count).toBe(1)
  })
})
