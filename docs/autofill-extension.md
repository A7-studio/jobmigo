# Autofill Chrome extension: scope

Status: 18 November 2026. Decision: **Greenhouse first**, other sites later.
Phase 0 (foundations) is built; the extension itself is not.

Phase 0 as built:

- Engine: `application_details` table and `GET/PUT /internal/profile/details`
  (`profile/details.py`); `autofill_event` table, `autofill.py` and
  `GET /internal/autofill/usage`, `POST /internal/autofill/fills`. Allowance per
  period: free 3, 7-day 30, 30/90-day 100. Counted outside the model-call ledger,
  because rule-based filling has no model cost and would skew the plan-cost report.
- Web: `extension_pairing` and `extension_token` tables (migration 0007; hashes only);
  `/api/extension/pairing` (cookie, not for guests), `/token` (code to token),
  `/tokens` and `/tokens/:id` (list and disconnect), and token-authenticated
  `/profile`, `/usage` and `/fills`. The profile sent to the extension holds only
  facts the person confirmed or edited.
- Settings has an "Application details" form and an "Autofill extension" card that
  makes the connection code. The pairing code is typed into the extension (8 characters,
  one use, 10 minutes). A browser-to-site hand-off can replace typing later.
- Phase 1, resume: `POST /api/extension/resume {url}` finds the person's saved job by
  its page address (query parameters and tracking tags ignored) and returns the newest
  CV for it as a PDF, built as the download button builds it (paid pass; refused while
  statements are flagged). The extension attaches it to the form's resume box and tells
  the person which file, or why it did not (job not saved, no CV yet, needs a pass).
- Phase 1, mark as applied: `POST /api/extension/applied {url}` moves the saved job at
  that page address to Applied (sets the applied date; never moves a job backwards from
  interviewing, offer or closed; an unsaved page is "not matched"). The panel offers it
  as a button the person presses after submitting; it never runs by itself.
- Phase 2, Lever: adapter on `jobs.lever.co` / `jobs.eu.lever.co` apply pages (single
  "Full name" box, links, location; checkboxes, radios, captcha and tracking fields are
  never touched). Shared code moved to `adapters/common.ts`; `site.ts` picks the adapter.
  Resume lookup uses the posting address (apply page minus `/apply`).
- Phase 2, Ashby: adapter on `jobs.ashbyhq.com` `/application` pages. Ashby draws a block
  (`.ashby-application-form-container`), not a `<form>`; yes/no questions are two buttons,
  pressed only for a plain yes or no from the saved details. Real page fixture; resume
  attaches to `#_systemfield_resume`; the posting address drops `/application`.
- Phase 2, drafted answers: `POST /api/extension/answer {url, question}` -> engine
  `/internal/jobs/form-answer` finds the saved job, loads confirmed facts and reuses the
  kit's answer writer and fact checker (`kit_write.write_answers`). Returns text, cited
  facts and flags. Counts as one "tailor" model call (free 2, 7-day 20, 30/90-day 60 a
  month; a failed or cached call is free). The panel lists empty long-text questions that
  the saved details cannot answer; the person presses "Draft an answer", edits, and
  presses "Use this answer". Nothing is stored, nothing is filled without that click.
- Phase 3, store: icons, `npm run release` (zip for the store), listing and privacy
  answers in `chrome-store-listing.md`, "Browser extension" section in the privacy notice.
- Apply queue (private, owner only): see `apply-queue.md`. Not in the store build.
- Not yet: saved-job detection on open (the match is used only by resume and applied).

## Goal

When a person opens a job application form, a Chrome extension fills it from their
confirmed Jobmigo profile, drafts answers to the open questions from their facts, and
attaches the CV Jobmigo made for that job. **The person reviews every field and presses
submit themselves.** It never submits, never applies in bulk, and never runs in the
background.

This keeps the product rule ("AI proposes, the user decides", `ai-workflows.md`) and
keeps us on the safe side of application systems that block bots.

## Why it is worth building

- Competitors sell it (Jobmate: per-month autofill allowances; Jobright: one-click
  autofill). It is the feature people name when asked what saves time.
- It is the natural paid allowance: rule-based filling costs us nothing, so it is a
  high-margin reason to buy a pass.
- It closes the loop: match found, fit checked, CV tailored, form filled, application
  tracked, all from facts the person confirmed.

## Non-goals

- Auto-apply or applying in bulk.
- LinkedIn Easy Apply and Workday at launch (hard, brittle, higher ban risk).
- Reading the person's inbox, browsing history or any page that is not an application.
- Firefox and Safari (later; Chrome and Edge share one build).

## The person's flow

1. Install the extension and sign in (a one-time pairing with their Jobmigo account).
2. Open any supported application form. A small panel says "Jobmigo can fill this".
3. They press **Fill**. Contact details, work history, links and the resume are filled.
4. Open-ended questions show a drafted answer in the panel, marked as AI and with the
   facts it used. The person edits, then presses **Use this answer** per question.
5. They review the page and submit it themselves.
6. The extension offers **Mark as applied**, which moves the job to Applied in Jobmigo.

One primary action per screen: **Fill**, then **Use this answer**.

## What it needs that does not exist yet

Checked against the code on 18 November 2026:

| Need | Today | Work |
|---|---|---|
| Contact and application details (phone, city, country, LinkedIn, website, GitHub) | Not in the profile. It holds experience, skills, achievements, projects, education | New "Application details" section in the profile, confirmed by the person |
| Standard answers (work authorization by country, notice period, salary expectation, relocation, "how did you hear about us") | None | Same section; each answer is the person's own choice, never guessed |
| A CV per job as a downloadable file | CV and letter are generated and exported | Expose the latest export for a job to the extension |
| Extension sign-in | Better Auth cookies for the site only | A pairing flow and a revocable extension token (below) |
| Autofill counts per plan | Plan limits cover fit checks, CVs, outreach | One new allowance, `autofill`, in the engine's plan table |

## Architecture

- **Chrome Manifest V3.** A content script per supported site reads the form and fills it;
  a service worker talks to our API; a side panel shows the review UI.
- **Narrow permissions.** Host permissions only for the application domains we support
  (`boards.greenhouse.io`, `job-boards.*.greenhouse.io`, `jobs.lever.co`,
  `jobs.ashbyhq.com`, `apply.workable.com`, later others) plus our own API. No "all
  sites" permission. This also speeds Chrome Web Store review.
- **Fill engine, rule-based first.** Each supported site has an adapter: how to find the
  form, and a map from its fields to profile fields (for example Greenhouse
  `first_name`, `last_name`, `email`, `phone`, `country`, `resume`, `cover_letter`).
  Fields are set the way a person would (focus, value, input and change events) so React
  and similar forms notice. Matching is by field label and name, not by position.
- **Unknown field = leave it empty and say so.** The panel lists what it could not fill.
  It never invents an answer for a field it does not understand.
- **Resume attach.** The content script fetches the CV file from our API and sets the
  file input with a `DataTransfer`, which works on standard file inputs.
- **Open questions.** Sent to the engine with the question text, the job description and
  the person's confirmed facts. The same fact checker used for CVs and letters flags any
  number or claim that is not in the facts. Result is a suggestion only.
- **Sensitive questions are skipped by default.** Gender, ethnicity, disability, veteran
  status and similar are never filled automatically.
- **Security.** The extension token is stored in `chrome.storage.local`, limited to the
  extension API, revocable from Jobmigo settings, and never sent to the page. Page
  content is data, not instructions: nothing on the page can change what we send.

## Sign-in and API

- **Pairing.** The extension opens `usejobmigo.com/extension/connect`; the signed-in
  person approves; Jobmigo returns a one-time code; the extension swaps it for a token.
  (Avoids reading the site's cookies and avoids typing a password into the extension.)
- **Endpoints (new, token-authenticated):**
  - `GET /api/extension/profile`: application details plus confirmed facts for filling.
  - `GET /api/extension/jobs/match?url=`: whether the page is a job the person saved, and
    its CV file.
  - `POST /api/extension/answer`: draft one open question.
  - `POST /api/extension/applied`: mark a job as applied.
  - `GET /api/extension/usage`: autofills left.
- **Counting.** One autofill is one form filled. Rule-based filling costs us nothing; each
  drafted answer is a model call and is counted with the existing usage ledger, so a
  failed one is never charged.

## Plans (proposal)

| Plan | Autofills a month |
|---|---|
| Free | 3 |
| 7 days | 30 |
| 30 and 90 days | 100 |

Jobmate gives 10, 50 and 150 on its free, Pro and Max plans, so these are in line. Tune
after we see real use.

## Privacy and store requirements

- **Single purpose** stated plainly: "fill job applications from your Jobmigo profile".
- Data used: your profile and the application page you opened. Nothing is read from other
  tabs or sites. Nothing is sold or shared.
- Privacy notice updated (extension section); the in-store listing links it.
- Chrome Web Store review typically takes days to weeks and can ask for changes. Plan
  for that on the launch date. Needs a developer account (a one-time fee of about $5).
- Chrome rejects obfuscated code and remote code: all code ships inside the package.

## Phases

| Phase | What | Rough effort |
|---|---|---|
| 0. Foundations | Application details in profile and settings; extension token and pairing; extension API; `autofill` allowance and usage | 1 to 1.5 weeks |
| 1. MVP | Extension shell and panel; Greenhouse adapter (contact, work history, links, resume, cover letter); fill report; saved-job detection; mark as applied | 1.5 to 2 weeks |
| 2. More sites and answers | Lever and Ashby adapters; AI answers for open questions with the fact check; standard-answer matching | 1.5 weeks |
| 3. Store launch | Store listing, privacy text, screenshots, review round trips, settings page to revoke the extension | about 1 week plus review time |
| 4. Later | Workable, SmartRecruiters, Workday; Edge listing; Firefox | per site, 3 to 5 days each |

These are rough solo-developer estimates with Claude Code doing most of the typing, not
commitments.

## Testing

- **Fixtures.** Save real application pages (Greenhouse, Lever, Ashby) as HTML fixtures
  and run each adapter against them, asserting which fields filled and with what.
- **End to end.** Playwright with the unpacked extension against a local mock form per
  site, and one manual pass on the live forms per release.
- **Failure behaviour.** A site changes its form: the adapter reports "could not fill N
  fields" and leaves them empty. It must never fill a wrong field silently.
- **Engine.** Tests for the answer endpoint and the allowance, as for CVs today.

## Risks

| Risk | What we do |
|---|---|
| Sites change their forms and adapters break | Match by label and name; fixtures catch it; show what could not be filled; keep adapters small |
| Application systems object to automation | A person is present and presses submit; no background runs; no bulk; start with systems that publish job boards openly |
| Chrome Web Store rejection or delay | Narrow permissions, single purpose, no remote code; submit early |
| Wrong answers on a form cost the person a job | Review before submit is the design; sensitive questions skipped; answers cite facts; unknown fields left empty |
| Token theft | Short-lived pairing code, revocable token, extension-only scope, nothing sent to the page |
| Kenyan market uses local boards, not these systems | Many Kenyan employers (and the five we already read) use Greenhouse, Lever and Ashby; add local-site adapters if partners allow |

## Success measures (first month after launch)

- Share of paying people who install it.
- Forms filled per installed user per week.
- Share of fields filled without a manual edit.
- Fill failures per site (adapter health).

## Decisions needed

1. Allowance numbers above, or different ones?
2. ~~Greenhouse only or three sites~~: decided, Greenhouse first.
3. Is the extension a paid-pass feature only, or should the free plan keep a small
   allowance (the proposal gives 3)?
4. Who creates the Chrome developer account, and under which name?
