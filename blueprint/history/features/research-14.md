# Feature: Company and recruiter research, and outreach messages

**From build-plan:** 14 and 15
**Status:** verified (automated tests; not yet seen in a browser)
**Branch:** feature/research-14

## What was built

- Migrations 0021 (`contact`, `company_brief`) and 0022 (`outreach`).
- A company brief from the posting alone (cheap-tier model): a short summary, up to six points each with the posting's own words, and up to four questions to ask. A point whose quote is not really in the posting is dropped, so "the posting says" is always true. Nothing from outside the posting is added.
- People to contact: added by hand (confirmed at once, since the person found them) or, when `HUNTER_API_KEY` is in `.env`, found through Hunter by company name only. Hunter results come unconfirmed, with their own confidence and source link, and only named, personal, confident (50 or more), well-formed addresses are kept. An address is never guessed or built from a name. Lookups are limited to 40 a month for everyone together and counted only when Hunter answers. The key is never logged or returned.
- Messages: a strong-tier draft (introduce myself, ask for a referral, or follow up; email, LinkedIn or other) written only to a person the user has confirmed, from confirmed facts only, with the same fact check as the CV (cited facts, numbers the facts do not state, length). Editing re-checks it. The person copies it and sends it themselves, then marks it sent (with the date); a sent message cannot be edited until marked not sent. Nothing is ever sent for the user.
- Web: a fourth section on the job page, "People to contact": the brief, the people (confirm, open their page, remove, write a message), "Add someone you found", "Find hiring contacts" (only when Hunter is set up, with the month's usage), and the messages log (copy, edit, I sent it, delete). Errors that need nothing from the person show as toasts.

## Notes

- Engine: ruff, mypy and 1,008 tests pass. Web: lint, typecheck, build and 323 tests pass.
- Needs migrations 0021 and 0022 and an engine restart. Not yet used in a browser (the servers were off).
- The independent review was not repeated for this feature.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":2185,"specSha256":"5f774e48803a20c72ffe7547eebf460f8bf3eec671d3f08d3360b237f9085286","branch":"refs/heads/feature/research-14","head":"6595a99e9035a6b8ce336ae05a4a42bc68f12f88","baseRef":"refs/heads/main","baseCommit":"33d99567e7aa27fc7355ab91d0a47fa8b6439dcc","sourceTree":"80be8f303f5efac0b8f6f02e85381cc7436fddc1","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
