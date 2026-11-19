# Chrome Web Store listing: Jobmigo autofill

Text to paste into the developer dashboard. Status: draft, 19 November 2026.

## Build the package

```bash
cd extension && JOBMIGO_URL=https://usejobmigo.com npm run release
```

This writes `extension/jobmigo-extension-<version>.zip`. Raise `version` in
`manifest.mjs` before each new upload (the store refuses a version it has seen).

## Store listing tab

- **Name:** Jobmigo autofill
- **Summary (132 characters max):** Fill job application forms from your confirmed
  Jobmigo profile. You review every field and press submit yourself.
- **Category:** Workflow & Planning (Productivity)
- **Language:** English
- **Description:**

  Jobmigo autofill fills job application forms on Greenhouse, Lever and Ashby with the
  details you confirmed in your Jobmigo account.

  - Fills your name, email, phone, location and links.
  - Attaches the CV Jobmigo made for that job.
  - Drafts answers to open questions from your own facts, only when you ask. You edit
    each draft and choose whether to use it.
  - Marks the job as applied in Jobmigo after you submit.

  It never submits a form, never applies in bulk and never runs in the background.
  Questions about gender, ethnicity, disability or veteran status are never filled.
  Fields it does not understand are left empty and listed for you.

  You need a Jobmigo account. Connect the extension from Settings in Jobmigo with a
  one-time code; you can disconnect it there at any time.

- **Icon:** `extension/icons/icon-128.png`
- **Screenshots (1280x800, 1 to 5):** still to take. Suggested: the panel on a
  Greenhouse form after Fill; a drafted answer with its cited facts; the Settings card
  with the connection code.
- **Small promo tile (440x280):** optional; still to make.
- **Homepage:** https://usejobmigo.com
- **Support:** the contact email from `CONTACT_EMAIL`.

## Privacy practices tab

- **Single purpose:** Fill job application forms from the person's Jobmigo profile.
- **Permission justifications:**
  - `storage`: keeps the connection token on this device so the person stays connected.
  - Host permission for usejobmigo.com: reads the person's profile, CV and allowance
    from their own Jobmigo account.
  - Content scripts on boards.greenhouse.io, job-boards.greenhouse.io,
    job-boards.eu.greenhouse.io, jobs.lever.co, jobs.eu.lever.co and jobs.ashbyhq.com:
    finds and fills the application form the person opened.
- **Remote code:** No. All code ships in the package.
- **Data collected** (tick these): Personally identifiable information (name, email,
  phone, address as typed in Jobmigo), Website content (the question text and page
  address, sent only when the person asks for a draft or a CV).
- **Certifications** (all true): not sold to third parties; not used or transferred
  for purposes unrelated to the single purpose; not used for creditworthiness or
  lending.
- **Privacy policy URL:** https://usejobmigo.com/privacy

## Before submitting

1. Chrome developer account (one-time fee of about $5), and the name it is under.
2. The live site is up at usejobmigo.com, so the package's address works.
3. Privacy notice names the AI provider actually used in production.
4. Screenshots taken on the live site.
5. One manual pass on a live Greenhouse, Lever and Ashby form with the release build.
