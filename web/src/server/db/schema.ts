import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  uniqueIndex,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()

// App tables ------------------------------------------------------------

export const user = pgTable(
  'user',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    authSubject: text('auth_subject').notNull().unique(),
    email: text('email').notNull().unique(),
    displayName: text('display_name'),
    locale: text('locale').notNull().default('en'),
    timezone: text('timezone').notNull().default('Africa/Nairobi'),
    status: text('status').notNull().default('active'),
    // Lifecycle emails the person can switch off. Receipts and pass reminders always go.
    emailDigest: boolean('email_digest').notNull().default(true),
    emailNews: boolean('email_news').notNull().default(true),
    // The person's own invite code, made the first time they open their invite link.
    referralCode: text('referral_code').unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'ck_user_status',
      sql`${t.status} in ('active', 'suspended', 'deleted')`,
    ),
  ],
)

export const role = pgTable('role', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
})

export const rolePermission = pgTable(
  'role_permission',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    permission: text('permission').notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permission] })],
)

export const staffMember = pgTable('staff_member', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  roleId: uuid('role_id')
    .notNull()
    .references(() => role.id),
  mfaEnforced: boolean('mfa_enforced').notNull().default(true),
  createdAt: createdAt(),
})

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staffMember.userId),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: uuid('target_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    reason: text('reason').notNull(),
    ip: text('ip'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('ck_audit_log_reason_not_empty', sql`length(trim(${t.reason})) > 0`),
  ],
)

// Better Auth tables (names mapped in src/lib/auth.ts) -------------------

export const authUser = pgTable('auth_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  // Set by Better Auth for someone trying Jobmigo without an account.
  isAnonymous: boolean('is_anonymous').default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const authSession = pgTable(
  'auth_session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
  },
  (t) => [index('auth_session_user_id_idx').on(t.userId)],
)

export const authAccount = pgTable(
  'auth_account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
      withTimezone: true,
    }),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('auth_account_user_id_idx').on(t.userId)],
)

export const authVerification = pgTable(
  'auth_verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('auth_verification_identifier_idx').on(t.identifier)],
)

// Waitlist (feature 28a) ---------------------------------------------------

export const waitlistSignup = pgTable(
  'waitlist_signup',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    status: text('status').notNull().default('pending'),
    consentTextVersion: text('consent_text_version').notNull(),
    consentedAt: timestamp('consented_at', { withTimezone: true }).notNull(),
    source: text('source'),
    tokenHash: text('token_hash').notNull(),
    tokenSentAt: timestamp('token_sent_at', { withTimezone: true }).notNull(),
    emailsSent: integer('emails_sent').notNull().default(1),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'ck_waitlist_signup_status',
      sql`${t.status} in ('pending', 'confirmed', 'unsubscribed')`,
    ),
    index('waitlist_signup_token_hash_idx').on(t.tokenHash),
  ],
)

// Payments (feature 40) -----------------------------------------------------

/**
 * One purchase of a pass. Kept as a financial record: it has no link to the user row, so
 * deleting an account leaves the amounts and dates and nothing else about the person.
 */
export const paymentOrder = pgTable(
  'payment_order',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    email: text('email').notNull(),
    product: text('product').notNull(),
    plan: text('plan').notNull(),
    days: integer('days').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull(),
    reference: text('reference').notNull().unique(),
    status: text('status').notNull().default('pending'),
    // A promo code used on this order, and how much it took off (smallest unit).
    promoCode: text('promo_code'),
    discountMinor: integer('discount_minor').notNull().default(0),
    providerId: text('provider_id'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    grantedAt: timestamp('granted_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'ck_payment_order_status',
      sql`${t.status} in ('pending', 'paid', 'granted', 'failed')`,
    ),
    index('payment_order_user_idx').on(t.userId),
  ],
)

/**
 * A question or problem sent to support. Removed with the account, because it is personal.
 * `status`: open (waiting for us), answered (waiting for them), closed.
 */
export const supportTicket = pgTable(
  'support_ticket',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    status: text('status').notNull().default('open'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'ck_support_ticket_status',
      sql`${t.status} in ('open', 'answered', 'closed')`,
    ),
    index('support_ticket_user_idx').on(t.userId),
    index('support_ticket_status_idx').on(t.status, t.updatedAt),
  ],
)

export const supportMessage = pgTable(
  'support_message',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTicket.id, { onDelete: 'cascade' }),
    fromStaff: boolean('from_staff').notNull().default(false),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('support_message_ticket_idx').on(t.ticketId, t.createdAt)],
)

/**
 * A one-time code the signed-in person approves so the browser extension can connect.
 * Only a hash is kept. A code works once and for a few minutes.
 */
export const extensionPairing = pgTable(
  'extension_pairing',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('extension_pairing_user_idx').on(t.userId)],
)

/**
 * A connected browser extension. The token itself is shown once and never stored, only its
 * hash. Revoking a token stops it at once; deleting the account removes them all.
 */
export const extensionToken = pgTable(
  'extension_token',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    label: text('label').notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('extension_token_user_idx').on(t.userId)],
)

/**
 * One lifecycle email sent, so each is sent once: `kind` (welcome, digest, pass_ending,
 * win_back) and a `key` that makes it unique (the day, or the pass end date).
 */
export const emailLog = pgTable(
  'email_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('email_log_once_uniq').on(t.userId, t.kind, t.key)],
)

/**
 * Someone who joined from another person's invite link. When they buy their first pass,
 * both get extra days, once (`rewardedAt`).
 */
export const referral = pgTable(
  'referral',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    referrerId: uuid('referrer_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    referredId: uuid('referred_id')
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: 'cascade' }),
    rewardedAt: timestamp('rewarded_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('referral_referrer_idx').on(t.referrerId),
    check('ck_referral_not_self', sql`${t.referrerId} <> ${t.referredId}`),
  ],
)

/**
 * A code staff make that takes a share off a pass at checkout. Counted when a payment is
 * granted, so an abandoned checkout does not use it up. One use per person.
 */
export const promoCode = pgTable(
  'promo_code',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull().unique(),
    percentOff: integer('percent_off').notNull(),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    active: boolean('active').notNull().default(true),
    note: text('note').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [
    check('ck_promo_code_percent', sql`${t.percentOff} between 1 and 90`),
  ],
)

/**
 * One AI training platform or role a staff member is pursuing, kept by hand. A blank
 * `role` means the platform itself.
 */
export const aiOpportunity = pgTable(
  'ai_opportunity',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    role: text('role').notNull().default(''),
    status: text('status').notNull(),
    url: text('url').notNull().default(''),
    pay: text('pay').notNull().default(''),
    nextStep: text('next_step').notNull().default(''),
    nextStepOn: date('next_step_on'),
    appliedOn: date('applied_on'),
    interviewedOn: date('interviewed_on'),
    notes: text('notes').notNull().default(''),
    tier: text('tier'),
    kenya: text('kenya').notNull().default('unknown'),
    lastContactOn: date('last_contact_on'),
    assessmentDueOn: date('assessment_due_on'),
    firstReplyOn: date('first_reply_on'),
    assessedOn: date('assessed_on'),
    passedOn: date('passed_on'),
    failedOn: date('failed_on'),
    workedOn: date('worked_on'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('ai_opportunity_user_idx').on(t.userId),
    check(
      'ck_ai_opportunity_status',
      sql`${t.status} in ('not_applied', 'applied', 'assessment_pending', 'assessment_passed', 'assessment_failed', 'interview_invited', 'interviewed', 'waiting_for_work', 'working', 'closed')`,
    ),
    check('ck_ai_opportunity_tier', sql`${t.tier} in ('A', 'B', 'C', 'D')`),
    check(
      'ck_ai_opportunity_kenya',
      sql`${t.kenya} in ('yes', 'no', 'unknown')`,
    ),
  ],
)

/** One staff member's sign-up kit: standard answers for AI training sign-up forms. */
export const signUpKit = pgTable('sign_up_kit', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  answers: jsonb('answers').notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})
