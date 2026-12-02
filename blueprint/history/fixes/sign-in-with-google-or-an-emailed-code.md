# Fix: Sign in with Google or an emailed code

**Type:** Fix
**Status:** verified 2026-12-02; awaiting independent review
**Branch:** fix/google-or-email-code-sign-in

## The problem

Signing in has more steps than it needs: a separate sign-up form with name, password
and consent, email confirmation, forgot-password and reset-password. The owner wants
only two ways in: Google, or a code sent by email.

## The fix

### Screen

- `/sign-in` and `/sign-up` show one form (headings differ, links and `next` still work):
  Continue with Google first, as the main (filled) button, then email and **Email me a code**.
- Second step: a 6-digit code field (`autocomplete="one-time-code"`), **Sign in**,
  **Send a new code** after a short wait, and **Use a different email**.
- A new address gets an account on its first correct code. No name is asked.
- Under the buttons: "By continuing you agree to the Privacy Policy and Terms."
  This replaces the consent checkbox.
- A new account goes to `/onboarding` when it started on `/sign-up` without `next`.
- Remove `/forgot-password`, `/reset-password` and `PasswordReset.tsx`.

### Server

- Better Auth `emailOTP` plugin (already part of the installed package; no new
  dependency, no migration for it): 6 digits, valid 10 minutes, 3 tries, stored hashed.
- Remove `emailAndPassword` and `emailVerification`.
- Disable the plugin routes that are not used (password reset, change email, verify
  email). Only sign-in codes are ever sent.
- Limits: the plugin's per-address-of-origin limits, plus at most 5 codes per email
  address per hour, and at most 60 codes an hour for addresses that have no account yet
  (held in memory; one web process). A person who already has an account is held to
  their own 5 only, so a flood of made-up addresses cannot stop them signing in. While
  the 60 are used, a new address is refused and an existing one is not, which tells a
  prober which addresses have accounts; it needs a sustained flood and 3 requests a
  minute per address, and is accepted for now. At most 10,000 addresses are held. The network address comes from `cf-connecting-ip` only when
  `TRUST_PROXY_HEADERS=true` (which the entrypoint allows only with
  `CLOUDFLARE_ONLY=true`), otherwise from `x-forwarded-for`, which Caddy writes itself.
  An address that is not a string of at most 254 characters with an `@` and a dot is
  refused with 400 before anything is counted or kept.
- A code that could not be sent is shown as an error, not as "sent".
- Sessions last 30 days instead of 7, so fewer sign-in emails are needed.
- Locally, with no `RESEND_API_KEY`, the code is printed to the web server log.

### Existing data

- An account made with a password signs in with a code to the same address and keeps
  all its work.
- A migration deletes the stored password sign-in rows (`auth_account` rows with
  provider `credential`) and the sessions of accounts whose address was never confirmed
  (not guests). Passwords are then no longer held. Cannot be undone.

### Words

- Privacy notice, terms, the Google error message, the sign-up reassurance panel if
  it mentions passwords, `docs/technical-design.md` section 6,
  `docs/deploy.md` (email is now required to sign in) and the project overview.

## Must not break

- A guest who signs in by code or Google keeps the work they did.
- `next` returns to the chosen page, for example a pass on billing.
- Invite links, account export and deletion, the browser extension pairing, staff access.
- Google still joins an account only when both sides confirmed the address.

## Out of scope

Asking for or editing a name, SMS or WhatsApp codes, magic links, two-factor sign-in,
changing the account's email address.

## Build steps

1. [x] Server: code sign-in, limits, disabled routes, password removed, migration.
   **Done when:** tests cover new account, returning account, old password account,
   guest keeping work, wrong and expired code, too many tries, the hourly cap, a failed
   send, and the password routes answering "not found".
2. [x] Screen: the two-step form and removed pages. **Done when:** every screen state
   has a test or browser evidence, at phone width too.
3. [x] Words and docs. **Done when:** no screen or notice mentions a password.
4. [x] Review repairs (F-229, F-230, F-233). **Done when:** a spoofed `cf-connecting-ip`
   no longer chooses the caller's address, the 61st code in an hour is refused as
   busy, oversized and malformed addresses are refused with 400 and not stored, and
   `docs/deploy.md` says to back up and count unconfirmed password accounts first.
   The overall cap of 60 an hour is a new number for the owner to confirm.
5. [x] Review repairs, second pass (F-234, F-236, F-237). **Done when:** people with an
   account still get codes while new addresses are refused as busy, the migration ends
   sessions of unconfirmed accounts and keeps guests' and confirmed ones' (tested by
   running the file), a broken mail setup is shown as "could not send", and the code
   sign-in route refuses a name, a picture or an oversized address.

## Verify

The `Verify` command in `AGENTS.md`, then in the local app: sign up with a code from
the log, sign out, sign in again, and start as a guest and sign in. Independent review
is required before completion (sign-in is sensitive).

## Evidence

- 2026-12-02, on `main` at `1281ab3`: web lint, types, build, Prettier and tests (522 passed, 1 skipped); engine ruff, format, mypy and tests (1250 passed, 11 skipped; no engine code changed here).
- Local preview: code sign-up to onboarding, wrong code message, sign-in page at 375 px without sideways scroll.
- Not tried: real email delivery, real Google sign-in. README screenshots still show the old forms.
- After the review repairs (step 4): web lint, types, build, Prettier and tests (527 passed, 1 skipped). No engine file changed since its run above, so the engine suite was not repeated. The test that sends a varying spoofed `cf-connecting-ip` from one address fails with the old header rule and passes now.
- After the second review repairs (step 5): web lint, types, build, Prettier, `drizzle-kit check` and tests (533 passed, 1 skipped). No engine file changed in this work, so the engine suite was not repeated since its 1250-passed run. The test that gives an account's address a code while the new-address share is used fails when the cap is applied to everyone.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":6423,"specSha256":"3c583047235cbb79700b35383c1bb890e8782217793a34e0f4f9a572caf8d053","branch":"refs/heads/fix/google-or-email-code-sign-in","head":"e43544c22cb2159433b597d603807212bf0c829f","baseRef":"refs/heads/main","baseCommit":"1281ab3839dd6712df5b55f28c044e57a38245b7","sourceTree":"a3d6daaa5a0e9c5e586c0e5a7e00fab0060f1005","landing":"local-merge","absentOptional":[]} -->

## Findings

### sign-in-with-google-or-an-emailed-code/F-229 [P2] closed - The limits on sending sign-in codes trust a client-set address header in the documented default deploy

**File:** web/src/lib/auth.ts:81, docs/deploy.md:151
**Found:** 2026-12-02 by /audit independent (scope: current; lens: security)
**Why it matters:** `ipAddressHeaders` always reads `cf-connecting-ip` first. The comment says the server accepts Cloudflare traffic only, but the runbook tells the owner to leave `CLOUDFLARE_ONLY=false`, and the waitlist code gates the same header on `TRUST_PROXY_HEADERS` for this reason. With the default, a caller who reaches the server (or any caller, since Caddy passes the header through) picks a new "address" per request, so the per-address-of-origin limits (3 codes and 3 tries a minute, 100 a minute, 10 guests an hour) do nothing. The send route is unauthenticated, mails any address, and has no global cap, only 5 per recipient per hour. That allows mail abuse of the sending domain and use of the Resend quota, which also carries receipts. Code guessing stays bounded by the per-address cap and 3 tries, so this is availability and reputation, not takeover. The new tests set a different `cf-connecting-ip` per call, which hides this.
**Suggested fix:** Read `cf-connecting-ip` only when `CLOUDFLARE_ONLY=true`; otherwise use only the header Caddy sets. Add a small global cap on codes sent per hour. Test a request that repeats one spoofed header and one that varies it.
**Resolution:** Repaired 2026-12-02: `clientAddressHeaders` reads `cf-connecting-ip` only when `TRUST_PROXY_HEADERS=true` (which the entrypoint allows only with `CLOUDFLARE_ONLY=true`), otherwise only `x-forwarded-for`, which Caddy overwrites. A 60-codes-an-hour cap for all addresses answers `CODES_BUSY`. Tests: a repeated address with varying spoofed headers is limited (it fails with the old header rule), the overall cap, the header choice. The sign-in tests now send the address in `x-forwarded-for`. Spec limit line updated; the number 60 is for the owner to confirm.
Closed 2026-12-02 by independent review of 1281ab3..04d9d06: `clientAddressHeaders` (web/src/server/sign-in-codes.ts:26) returns only `cf-connecting-ip` when `TRUST_PROXY_HEADERS=true` (the entrypoint refuses that without `CLOUDFLARE_ONLY=true`, web/docker-entrypoint.sh:7) and otherwise only `x-forwarded-for`, which Caddy 2 overwrites for untrusted clients; the tests that vary a spoofed header from one address pass (`web` Vitest 527 passed). The repair adds a new availability lever, recorded as F-234; the interim deploy state is F-238.

### sign-in-with-google-or-an-emailed-code/F-230 [P2] closed - The hourly code counter counts and stores unchecked input, and its memory is not bounded

**File:** web/src/server/sign-in-codes.ts:14, web/src/lib/auth.ts:99
**Found:** 2026-12-02 by /audit independent (scope: current; lens: security)
**Why it matters:** The before hook calls `allowCode(body.email)` before the plugin checks the address. Reproduced: a 300,000-character `email` is stored as a map key for the hour and then answers 500 (the verification insert fails). Cleanup only drops addresses whose sends are all over an hour old, so once 10,000 addresses are held, nothing is freed, the map keeps growing, and every call walks all of it. Malformed addresses also use up the allowance of the address they normalise to. Reachable without signing in (and without a per-address-of-origin limit when F-229 applies).
**Suggested fix:** Before counting, reject anything that is not a string of at most 254 characters matching the address pattern, with a 400. Give the map a hard size (refuse new addresses, or drop the oldest) and test an oversized and a malformed address.
**Resolution:** Repaired 2026-12-02: the before hook refuses anything that is not a string of at most 254 characters with an `@` and a dot, with 400 `INVALID_EMAIL`, before anything is counted. Only allowed requests are stored, so the map holds at most one hour of the overall cap. Tests: a 300,000-character address and malformed values answer 400, send nothing and count nothing.
Closed 2026-12-02 by independent review of 1281ab3..04d9d06: `looksLikeAddress` runs before `allowCode` (auth.ts:103), only allowed requests are stored, so the map holds at most 60 keys; the 300,000-character case answers 400 in the test. Addresses that pass the pattern but fail Better Auth's stricter check still count once (F-235).

### sign-in-with-google-or-an-emailed-code/F-233 [P3] closed - The migration cannot be undone, runs on container start with no backup step, and strands accounts whose address was never confirmed and cannot receive mail

**File:** web/drizzle/0010_remove_passwords.sql:2, web/docker-entrypoint.sh:10, docs/deploy.md
**Found:** 2026-12-02 by /audit independent (scope: current; lens: security)
**Why it matters:** The old sign-up never required a confirmed address ("encouraged, never required"). A password account made with a mistyped or dead address could sign in with its password but can never receive a code, so after this migration its owner and their work are locked out, and `deploy.sh --rollback` cannot bring the passwords back (the old reset flow could not mail them either). `deploy.sh` takes no backup before the container migrates; only the nightly timer does. Checked here: Google rows stay, an old unconfirmed account signs in with a code and loses its old sessions.
**Suggested fix:** Before releasing, run `select count(*) from auth_user u join auth_account a on a.user_id = u.id where a.provider_id = 'credential' and u.email_verified = false` and `deploy/backup.sh`, and write both steps in `docs/deploy.md`. Nothing shipped is lost.
**Resolution:** Repaired 2026-12-02: `docs/deploy.md` (section 13) says to run `deploy/backup.sh`, count unconfirmed password accounts with a given query, and restore from the backup to undo. The migration itself is unchanged and still runs automatically; the owner decides about those people before deploying.
Closed 2026-12-02 by independent review of 1281ab3..04d9d06: `docs/deploy.md` section 13 has the backup step, the count query (reads correctly: unconfirmed, has a credential row, no other provider) and the restore note. The migration stays automatic by design. Legacy sessions are not removed by it (F-236).

### sign-in-with-google-or-an-emailed-code/F-234 [P2] closed - The new 60-an-hour cap for all addresses lets one machine switch off email sign-in for everyone (needs a decision)

**File:** web/src/server/sign-in-codes.ts:8, web/src/server/sign-in-codes.ts:58, web/src/lib/auth.ts:110
**Found:** 2026-12-02 by /audit independent (scope: current; lens: security)
**Why it matters:** The send route needs no sign-in, and Better Auth allows 3 sends a minute per network address (test "limits how often one network address can ask"). One address therefore spends the 60-an-hour share in about 20 minutes, with made-up `x@example.com` addresses, and every other person then gets `CODES_BUSY` for the rest of the hour, new sign-ups and returning email users alike (Google still works). It can be repeated every hour at a cost of about 3 requests a minute. The cap is what stops mail abuse, so it is a trade-off, and the spec marks the number 60 as the owner's to confirm; but the cap as built also blocks addresses that already have accounts, which cannot be abused to make accounts.
**Suggested fix:** Keep the cap only for addresses that have no account (check `findUserByEmail` or apply it in the plugin's `sendVerificationOTP` for unknown users), so existing users always get a code subject to their own 5-an-hour limit; or raise the number and alert on `CODES_BUSY` through the existing server alerts. Shipped behaviour that would change: returning users keep getting codes during a flood. Nothing else is lost.
**Resolution:** Repaired 2026-12-02: the overall cap of 60 an hour applies only to addresses with no account (`hasAccount` looks the address up); a person with an account is held to their own 5 an hour. The table of addresses has a hard size of 10,000. Tests: with the cap used, an account's address still gets a code and a stranger gets `CODES_BUSY` (fails when the cap applies to everyone), accounts do not use the new-address share, and the size bound. Trade-off recorded in the spec: while the cap is used, the different answers tell a prober which addresses have accounts. The number 60 is still for the owner to confirm.
Closed 2026-12-02 by independent review of 1281ab3..e43544c: `allowCode(email, known)` applies the 60-an-hour share only when `known` is false (`hasAccount` looks the lowercased address up in `auth_user`); an account's address is held to its own 5 and is never refused as busy by the overall share (test 'keeps sending to people who have an account while new addresses wait' passes; 533 passed). Memory is bounded: only allowed requests are stored, `asked` holds at most 10,000 keys of at most 5 stamps, `sentAt` at most 60, and expired addresses are dropped on each call. The one-machine flood of new sign-ups (about 20 minutes to use the share) remains by design and is recorded in the spec with the number 60 left for the owner to confirm; it is not a defect of the repair. Residual (not a finding): at 10,000 held addresses a not-yet-held known address is also answered busy, which needs 10,000 distinct real accounts asked within an hour.

### sign-in-with-google-or-an-emailed-code/F-236 [P3] closed - Sessions and unconfirmed accounts that existed before the migration are not cleaned up by it

**File:** web/drizzle/0010_remove_passwords.sql:2
**Found:** 2026-12-02 by /audit independent (scope: current; lens: security)
**Why it matters:** The migration deletes only `credential` account rows. An unconfirmed password account (possibly pre-registered by someone else for another person's address) keeps any session its creator holds, and sessions now refresh toward 30 days while it is used. The real owner's first code sign-in removes those sessions (Better Auth `revokeUnprovenAccountAccess`), but until then the pre-registrant stays signed in to an account that now has no password. Reachable only for accounts that already existed before this release.
**Suggested fix:** Add to the migration `DELETE FROM auth_session WHERE user_id IN (SELECT id FROM auth_user WHERE NOT email_verified)`, and say so in the deploy note. Confirmed accounts keep their sessions, so nothing a real user relies on is lost beyond unconfirmed accounts signing in again by code.
**Resolution:** Repaired 2026-12-02: migration 0010 also deletes the sessions of users whose address was never confirmed, except guests. A test runs the migration file against seeded users and checks that only the password rows and those sessions go. The deploy note says those people are signed out.
Closed 2026-12-02 by independent review of 1281ab3..e43544c: `0010_remove_passwords.sql` deletes only `auth_account` rows with provider `credential`, then `auth_session` rows of users with `email_verified = false` and `is_anonymous IS NOT TRUE` (null counts as not a guest). The migration test runs the real file over seeded unconfirmed, confirmed and guest users and asserts only the credential rows and the unconfirmed user's session go; Google rows, users, and confirmed and guest sessions stay. `drizzle-kit check` is clean and the journal entry is later than the previous one.

### sign-in-with-google-or-an-emailed-code/F-237 [P3] closed - Two code-path inputs are not bounded or marked failed: `name` and `image` on `/sign-in/email-otp`, and a missing `MAIL_FROM`

**File:** web/src/lib/auth.ts:95, web/src/server/sign-in-codes.ts:66, web/src/server/emails.ts:104
**Found:** 2026-12-02 by /audit independent (scope: current; lens: security)
**Why it matters:** (1) The code sign-in route accepts `name` and `image` from the caller and stores them for a new account (Better Auth schema, no length limit; `linkGuest` copies the name to the app user). The screen never sends them, and nothing is ever rendered unescaped that was found, so this is oversized or misleading stored text, not a breach. The `email` field on this route is also unbounded (the 254 limit applies only when sending). Reasoned from the plugin source, not run. (2) `sendQuietly` evaluates its default `getEmailProvider()` outside its `try`; with `RESEND_API_KEY` set and `MAIL_FROM` missing it throws, `sendCode` rejects before `failed.add`, the plugin swallows it, and the person is told the code was sent. Rare configuration error, not run.
**Suggested fix:** In the before hook, for `/sign-in/email-otp` drop `name` and `image` and apply `looksLikeAddress` to `email`; in `sendCode` wrap the call in `try/catch` and mark the failure. Nothing is lost (no screen sends a name).
**Resolution:** Repaired 2026-12-02: `sendCode` marks a failure when the mail setup throws (a test makes it throw and expects `CODE_NOT_SENT`); the code sign-in route refuses a `name`, an `image` or an address that is not a plain address of at most 254 characters, with 400 (tested).
Closed 2026-12-02 by independent review of 1281ab3..e43544c: the before hook on `/sign-in/email-otp` refuses a non-address, an address over 254 characters, and any `name` or `image` (even null) with 400 `INVALID_EMAIL` before the plugin runs (test checks name, image and a 300,000-character address, and that no user is stored, then a plain request works). `sendCode` now wraps `sendQuietly` and the provider lookup in `try/catch` and marks the failure, so a throwing mail setup answers 503 `CODE_NOT_SENT` (test with `getEmailProvider` throwing passes). Better Auth 1.7.18 awaits the send (`runInBackgroundOrAwait`), so the after hook sees the mark.

## Independent review

**Status:** passed
**Target commit:** e43544c22cb2159433b597d603807212bf0c829f
**Base commit:** 1281ab3839dd6712df5b55f28c044e57a38245b7
**Base ref:** main
**Spec hash:** 3c583047235cbb79700b35383c1bb890e8782217793a34e0f4f9a572caf8d053
**Prepared by:** claude
**Builder model:** claude-sonnet-5-5
**Requested reviewer:** claude
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-02T18:58:12Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-02T19:10:00Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `<base>..<target>` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `cd web && npm run lint` (eslint): pass
- `cd web && npm run typecheck` (tsc --noEmit): pass
- `cd web && npx prettier --check src tests` (the CI form): pass; `prettier --check` on `drizzle/meta/_journal.json` warns, and it did the same at the base (generated file, outside the CI scope)
- `cd web && npm run build`: pass
- `cd web && TEST_DATABASE_URL=postgresql://jobmigo:jobmigo@localhost:5442/jobmigo_web_test BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET=<throwaway CI value> node node_modules/vitest/vitest.mjs run`: pass, 63 files passed and 1 skipped, 533 tests passed and 1 skipped
- `cd web && DATABASE_URL=<test database> node node_modules/drizzle-kit/bin.cjs check`: pass
- Engine tests: not rerun (no engine file in the delta)

### Evidence

- Reviewed 1281ab3..e43544c from scratch: `web/src/server/sign-in-codes.ts`, `web/src/lib/auth.ts`, `web/drizzle/0010_remove_passwords.sql` and its journal, `web/src/server/emails.ts`, `web/src/components/AuthForm.tsx`, `web/src/lib/auth-copy.ts`, `docs/deploy.md`, `web/tests/sign-in.test.ts`, with the Better Auth 1.7.18 plugin source checked for send awaiting and disabled paths.
- New-address cap: `allowCode(email, known)` applies the overall 60 only when `known` is false; an account's address is limited by its own 5; memory is bounded (only allowed requests stored, at most 10,000 keys, 60 overall stamps, expired addresses dropped each call). Tests pass.
- Migration: deletes only `credential` account rows and sessions of unconfirmed non-guest users; a test runs the real SQL file over seeded users and checks the rest stays.
- Mail failure: `sendCode` catches a throwing mail setup and a false send, the after hook answers 503 `CODE_NOT_SENT`; code sign-in refuses name, image and oversized or malformed addresses with 400.
- Not exercised: real mail delivery, real Google sign-in, a real Cloudflare setup, a browser run.

### Findings

- Closed this pass: F-234, F-236, F-237 (F-229, F-230 and F-233 were closed earlier and re-confirmed against the new code).
- Still open, P3 only: F-231, F-232 (migration part now tested), F-235, F-238.
- No new findings. No P0 or P1 finding is open or fixed.

### Remaining risk

- The overall cap of 60 an hour is the owner's number to confirm, and one machine can use the new-address share in about 20 minutes (accepted trade-off in the spec); while it is used, the different answers show which addresses have accounts.
- At 10,000 held addresses a not-yet-held existing account is also answered busy; it needs 10,000 real accounts asked within an hour.
- Until the origin is locked to Cloudflare, visitors may share one rate-limit address (F-238).
- Google joining, the leftover GET routes and most screen states have no test (F-232); real delivery and Google were not tried.
