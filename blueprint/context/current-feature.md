# Feature: Location-first search (rings)

**From build-plan:** none (follow-up to Kenya-first search, 2026-12-14)
**Build attempt:** 1
**Branch:** `feature/location-first-search` (cut from `origin/staging` at `d6fed32`; release via staging, then a pull request to `main`)
**Status:** APPROVED (2026-12-15, via the parent session). Building.

## Goal

A person in Kenya opens Today and sees, in this order: jobs in Kenya, then remote jobs open to Kenya, never remote jobs restricted to another region, and no on-site jobs abroad unless they turned on "Open to relocating". Each card says which of the three it is.

## What we found (why results are mostly American)

1. **Found boards ignore place.** `sources.find_boards` searches `site:<ATS hosts> "<role>" remote` with no location. The answer is shared by everyone and stored by role words only (`found_board(board, words)`, `board_search(words, kind)`), so a Nairobi account reads boards that Google ranked for the whole world, which are mostly US companies.
2. **Free remote feeds are worldwide** (Remotive, Remote OK, Jobicy, Himalayas). Only the filter `outside_reach` removes region-restricted ones, and only when the feed states a region.
3. **Abroad on-site is not hidden.** Reach 2/3 (elsewhere in Africa, unclear) jobs are shown, and there is no relocation setting.
4. **Google Jobs already uses the track location** (Kenya by default). It is the only ring-A source today, one search per track.
5. His local checkout was stale (main at `b2b70cb`), which explains the old order he sees locally. Not a code change.

## Source terms (unchanged from the Kenya-first spec)

Read only: Lever, Greenhouse and Ashby public feeds, MyJobMag RSS, Career Point Kenya RSS, Google Jobs and Google site searches through SerpApi (licensed). Fuzu, BrighterMonday, LinkedIn and OpenedCareer stay as "Search on" links. Nothing new is read directly.

## Rings

| Ring | Meaning | `reach` (exists) | Shown by default |
|---|---|---|---|
| A. In your place | In the person's town or country | 0 | Yes, first |
| B. Remote, open to you | Remote and worldwide, Africa, EMEA, East Africa, or names the country | 1 | Yes, second |
| Unclear place | No place stated | 3 | Yes, after ring B |
| C. Abroad | On-site or place-locked elsewhere in Africa or the world | 2 | **No**, unless "Open to relocating" is on |
| Filtered | Remote but limited to other regions (US-only, EU-only) | 4 (state `filtered`) | No; shown in Filtered with the reason |

`reach` and `outside_reach` already exist; this feature changes who sees what and where searches look.

## In scope

1. **Site searches by ring** (`sources.find_boards`): take a ring and the person's place words.
   - A: `site:jobs.lever.co OR site:boards.greenhouse.io OR site:job-boards.greenhouse.io OR site:jobs.ashbyhq.com "<role>" ("<city>" OR "<country>")`, e.g. `("Nairobi" OR "Kenya")`.
   - B: same hosts, `"<role>" remote ("<country>" OR "Africa" OR "EMEA" OR "worldwide" OR "anywhere")`.
   - Role and place words are cleaned the same way (no quotes or operators). Hosts are still checked exactly.
2. **Boards stored with the country they were found for.** Migration `0040`: `found_board` and `board_search` gain `country text not null default ''`, and `board_search` a `ring`. Primary keys become `(board, words, country)` and `(words, kind, country, ring)`. Still no user id. A user reads only boards found for their own country; old rows with `''` are not read and expire after the usual 30 days.
3. **Search order and budget** (`found._claim`): due searches are taken ring A first, then B; one search is shared by everyone with the same country, role words, host kind and ring. The key stays at 200 a month for Google Jobs and site searches together (`KEY_PER_MONTH`), and the 2-a-day and 60-a-month site-search caps stay.
4. **Hide abroad by default.** New `discovery_setting.open_to_relocating boolean not null default false`, saved through the existing settings route and page ("Open to relocating: also show jobs abroad"). Ring C (reach 2) matches are stored as now, but `list_matches` and Today leave them out unless the setting is on. The All jobs view can still show them under "Other countries", so nothing is lost.
5. **Ranking:** ring (reach), then fit score, then newest, on Today and the jobs list (`list_matches`, `browse` sort "For you"). Note: today's order is reach, newest, score; this changes it as asked. "Best fit" and "Newest" sorts stay.
6. **Card labels** say "In Kenya", "Remote, open to Kenya" or "Abroad", using the person's country name, not "Near you".
7. **Region-restricted remote jobs** are filtered with the reason shown (existing `outside_reach`); a test pins that "Remote, US only" never reaches Today for a Kenyan account.
8. **Budget on admin:** a small card on the admin AI page, next to AI costs: searches used and left this month for the whole key (from `source_call`, user `EVERYONE`), split Google Jobs and site searches.

## Out of scope

Reading Fuzu, BrighterMonday, OpenedCareer or LinkedIn. New paid sources. Changing fit scoring. Adding the Kenyan sources to existing accounts' saved lists (separate). Digest wording. Pushing to `main`.

## Build steps

- [ ] 1. **Query building.** Ring-aware `find_boards` queries and place-word cleaning. *Done when* offline tests show the exact A and B query text for Nairobi/Kenya, an empty place (Kenya on Nairobi time), and hostile words (quotes, `OR`, `site:`) cleaned.
- [ ] 2. **Storage.** Migration `0040` (country, ring, `open_to_relocating`), models, `found.find`/`_claim`/`read` by country and ring. *Done when* tests show two countries do not share boards, ring A is claimed before B, the daily/monthly/key caps hold, and old `''` rows are not read.
- [ ] 3. **Hiding and ranking.** Relocating setting through the settings model, route and page; `list_matches`/`browse` leave out reach 2 unless on; order reach, score, newest. *Done when* tests cover each ring in order, ring C hidden then shown with the setting, and a US-only remote job filtered.
- [ ] 4. **Web.** Card labels with the country name, the settings switch, Today order. *Done when* Vitest covers labels and ordering.
- [ ] 5. **Budget on admin.** *Done when* used and left this month are shown and tested.
- [ ] 6. **Verify.** Run the Verify command from `AGENTS.md` in full. Then ask before committing.

## Data / contracts

- `found_board(board, words, country)`, `board_search(words, kind, country, ring)`; `discovery_setting.open_to_relocating` default false.
- Settings PUT/GET gain `openToRelocating` (boolean). `MatchOut.reach` unchanged.
- `GET /discovery/matches`: ring C excluded unless the setting is on; order reach, score, newest.
- `GET /discovery/browse`: unchanged shape; the "elsewhere" filter still lists ring C.

## Testing

Engine: pytest offline with fixture answers; web: Vitest; then the full Verify. Not covered by automated tests, so reported as not verified until run: a real search on staging with the SerpApi key (it spends from the 200 a month). Migration tests run against a migrated database, which caught the last constraint miss: every new column or allowed value gets a saved-through-the-API test.

## Notes for the AI

Never read the sites marked "Not read". Do not stage `deploy/.env.production.example` or `docs/title-focus-improvements.md`. No AI attribution trailers in commits (the user's rule for this task). Never push to `main`; push only the feature branch, and give the compare link for the pull request into `staging` (gh cannot create pull requests). Ask before committing.

## Decisions (answered 2026-12-15)

1. Order inside a ring: fit, then newest.
2. Budget display: a card on the admin AI page, used and left this month, split Google Jobs and site searches.
3. Unclear places (reach 3): visible, after ring B. Only reach 2 is hidden unless Open to relocating is on.
4. Old found boards with no country: no special case; they expire after 30 days.
