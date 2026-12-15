# Feature: Today page redesign (trust fixes, cleaner cards, list and detail)

**From build-plan:** none (follow-up to location-first search, 2026-12-16)
**Build attempt:** 1
**Branch:** `feature/today-redesign` (cut from `origin/staging` at `6403ef3`; release via staging, then a pull request to `main`)
**Status:** BUILT (2026-12-16): cap at 49, 2 per company; layout changed on 2026-12-16 to full-width rows with a drawer (like Jobright). Verify passed; waiting to commit.

## Goal

Today shows more jobs per screen, each one honest about where it is and how well it fits, and lets a person decide quickly. Benchmark: Jobright's dashboard (a compact list, one job open beside it).

## What we found (from the live page, 2026-12-16)

1. **Wrong place.** Google Jobs labels many remote jobs with the place we searched for. Reddit's "Senior Frontend Engineer" came back with location `Kenya`, and its text says "Headquarters: Remote - United States". `places.reach` then gives ring A and `nearness` adds "In Kenya, where you are" and +12 points.
2. **Seniority ignored.** `matching._JUNIOR` misses "new grad", "entry-level", "entry level" and "early career". "Full-Stack Software Engineer (New Grad)" scored 100% and "Remote Entry-Level Full-Stack Engineer" 85% for a senior engineer. Even when the pattern hits, the -25 is undone by the +20 title-skill bonus and the place points. `facts._ENTRY` already knows "entry-level"; the two lists disagree.
3. **Aggregator floods.** Three of the six top picks are HireLane re-posts. Nothing limits how many jobs one company fills.
4. **Repeated and noisy cards.** The run summary shows twice (heading line, and again as the notice after Search now). A card names the place up to four times (meta line, ring chip, place chip, the "where you are" reason) and can carry "Remote, open to Kenya", "Remote, anywhere" and "Remote" together. The description snippet is often marketing text. The source name ("Google Jobs") means nothing to a job seeker.
5. **Space.** Four columns of tall, uneven cards show about six jobs per screen; about 380px of header and filters come before the first job.

## In scope

### 1. Trust fixes (engine)

- **Place from Google Jobs.** In `matching.score_for`, when the posting's location names only countries (no town) and its text states a remote scope or base in a country the person is not in (`Remote - United States`, `Remote (US)`, `based in the US`, `US-based`, `within the United States`, and the same for Canada, UK, EU/Europe, India, Australia, Brazil, Mexico, LATAM, APAC), treat the location as not stated: reach 3, no `nearness` points, no "where you are" reason. If the text also names the person's country, keep it as it is.
- **Seniority.** One shared entry-level pattern (`matching` and `facts` both use it): intern, internship, trainee, graduate, new grad, recent grad, entry-level, entry level, early career, junior, jr. An entry-level match has its score capped at 49 ("Possible") after every bonus, and the reason reads "Entry-level role". Applies only when the track's roles are not themselves entry level (a "Junior developer" track keeps today's behaviour).
- **One company, at most two.** `list_matches` shows at most 2 new matches per company (by normalised name), best first; the rest stay in All jobs. The same title and company found twice (different sources) shows once.

### 2. Cleaner cards (web)

- **One place label**: the ring words only ("In Kenya", "Remote, open to Kenya", "Abroad"). Drop the `facts.place` chip, and drop the location from the meta line when a ring label shows; show the raw location only for unclear places.
- **Chips**: level only when it is entry level (warning tone) or lead; job type only when not full time. No "Remote" chip beside a remote ring label.
- **Reasons**: at most two, with the "where you are" reason dropped (the label says it).
- **No snippet** on the card; it moves to the detail panel.
- **No source name** on the card; it stays in the detail panel and the filter.
- **Summary once**: the notice after Search now replaces the heading line instead of repeating it.

### 3. Rows and drawer (web)

- **Full-width rows**, like Jobright: company initial, title (wraps), company and pay, an icon line (place label, work style, job type, level in warning colour when entry level, posted), the top reason; on the right the score ring with the fit in words ("Strong match") and the keep, skip and open buttons. On a phone the score and buttons sit under the job.
- **Drawer**: a row opens the job in a drawer from the right (the whole screen on a phone) with title, company, place label and raw location, posted, pay, source, all reasons, the snippet and the actions with words. A backdrop click, "Back to the list" or Esc closes it. Deciding inside it moves to the next job.
- **Slimmer header**: tabs and Search now on one row; one filter row with the search box, Where, Sort and a "Filters" button that opens the rest; active filters as removable chips.

### 4. Ring groups and keyboard

- With the "For you" sort and no filters, the list is grouped under headings: "In Kenya (n)", "Remote, open to Kenya (n)", "Place not stated (n)", and "Abroad (n)" only when Open to relocating is on. "Top picks" goes (the groups replace it).
- Keys on the list: `j`/`k` move, Enter opens the drawer, Esc closes it, `y` interested, `n` not for me, `o` read the posting, `?` shows the keys. Ignored while typing in a field; Enter on a button or link presses it as usual.
- After a decision the row leaves and the next one is selected; an "Undo" link in the notice for a few seconds puts it back (the existing `decide(match, 'new')`).

## Out of scope

Fit scoring beyond the seniority cap. New sources. Company logos from a service (initials only). The All jobs, Filtered, Skipped and Kept views keep the grid until the new list is approved in use. Digest emails.

## Build steps

- [x] 1. **Place fix.** Pattern and rule in `matching`. *Done when* tests show the Reddit case (location `Kenya`, text "Remote - United States") gets reach 3 and no "where you are", while a Nairobi job and a "Remote, Kenya or US" job keep reach 0.
- [x] 2. **Seniority cap.** Shared pattern; cap at 49. *Done when* tests cover new grad, entry-level, early career, a junior track that is not capped, and the 100% case from the page now below 50.
- [x] 3. **Company limit and duplicates** in `list_matches`. *Done when* tests show 3 matches from one company → 2 on Today and 3 in All jobs, and a same-title-same-company pair shows once.
- [x] 4. **Card content** (`factLabels`, `match-card`, `today-matches`). *Done when* Vitest covers one place label, the chip rules, two reasons and the summary shown once.
- [x] 5. **Rows and drawer** (`match-list.tsx`: `MatchRow`, `MatchDetail`, `MatchList`). *Done when* Vitest covers the row facts, the drawer content and Enter/Esc; checked in the browser at 375px and 1440px.
- [x] 6. **Groups and keys.** *Done when* Vitest covers the groups and each key, and keys do nothing in the search box.
- [x] 7. **Verify.** The Verify command from `AGENTS.md` in full, a look at Today locally in light and dark, then ask before committing.

## Data / contracts

- No migration. `MatchOut` unchanged; the company limit is applied when listing.
- Stored scores are not rewritten; the place and seniority rules apply to matches found from the next search on.

## Testing

Engine: pytest offline with fixture postings (shaped like the Reddit and HireLane ones from the page, with made-up text). Web: Vitest. Browser check at 375px and 1440px, light and dark.

## Notes for the AI

Use made-up data in tests and screenshots. Do not stage `deploy/.env.production.example` or `docs/title-focus-improvements.md`. No AI attribution trailers in commits (the user's rule). Never push to `main`. Ask before committing.

## Decisions to confirm

1. Entry-level jobs for a senior track: **cap at 49 ("Possible")**, or filter them out with the reason?
2. Company limit on Today: **2 per company**, or another number?
3. Detail view: first built as a panel beside the list, then changed to full-width rows with a drawer (2026-12-16).
