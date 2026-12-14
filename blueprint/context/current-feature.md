# Feature: Kenya-first job search

**From build-plan:** none (new; user complaint 2026-12-14)
**Build attempt:** 1
**Branch:** `feature/kenya-first-job-search` (cut from `origin/staging`; release via staging, then a pull request to `main`; nothing is pushed to `main`)
**Status:** SPEC, awaiting user approval. No code written.

## Goal

A person in Kenya opens Search and sees Kenyan jobs (and remote jobs that Kenyans may take) first, newest first, with the best-fitting ones highlighted, and can browse every job found, not only the top matches.

## What we found (why foreign jobs dominate)

1. **One Kenyan source.** Of the 7 feeds, only MyJobMag (RSS) is Kenyan, plus Jobgether (Africa-open remote) and ReliefWeb (needs an approved name). Remotive, Remote OK, Jobicy and Himalayas are foreign remote boards. Kenya-hiring company boards are 5 (`KENYA_BOARDS`).
2. **No location tier in ranking.** `matching.score_for` adds `nearness` (+12 same country, +15 same town), so a Kenya job and a worldwide-remote job with the same title fit score almost the same. `_search` keeps the top 50 new by score; `list_matches` orders by `found_at` then score; the web grid defaults to "Best match". Location never decides order.
3. **Location can be empty.** Nearness and the `outside_reach` gate need `track.locations`. A new user with no location gets no Kenya preference, though their account time zone is `Africa/Nairobi`.
4. **"All jobs" cannot be seen.** A posting scoring under 30, or whose title does not fit a target role, is dropped without a trace (`score_for` returns None). Stored matches are capped at 50 new and 100 filtered per run and 300 per list. The list is "top matches" only.
5. **Fuzu, LinkedIn, OpenedCareer, BrighterMonday are not sources, and mostly cannot be.** See the table.

## Source terms (checked 2026-12-14)

| Site | Finding | Decision |
|---|---|---|
| Fuzu | Service Terms (https://www.fuzu.com/legal/terms) forbid scraping or extracting platform data without authorisation; no public API or partner feed found. | **Not read by Jobmigo.** Reached only through Google Jobs and a "search on Fuzu" link. |
| LinkedIn | robots.txt and User Agreement prohibit automated access without permission. | **Not read.** Same two routes. |
| OpenedCareer | Terms of use section 7: "No copying jobs or profiles off OpenedCareer with bots". Its `/api/jobs` is its own site API, not a published feed. | **Not read.** Same two routes. |
| BrighterMonday | robots.txt disallows `/job/` and search URLs. | **Not read.** Same two routes. |
| MyJobMag Kenya | Public RSS feed (`jobsxml.xml`), already used; robots allows it. | Keep. |
| Career Point Kenya | WordPress RSS `/feed/` (robots allows all, hourly feed). Link-out and short excerpt only. Its terms page was not read; confirm before release. | **Add.** |
| Company boards (Greenhouse, Lever, Ashby) | Public documented job-board APIs built for this. | Keep; **add** more Kenya-hiring companies (tokens verified live at build time; only those that answer). |
| Google Jobs through SerpApi | Licensed paid API that lists Fuzu, LinkedIn, BrighterMonday, OpenedCareer and employer postings, with apply links. Already integrated; needs `SERPAPI_API_KEY`; 140 searches a month. | **Primary route to those platforms.** Kenya queries first. |

"Search on Fuzu / LinkedIn / OpenedCareer / BrighterMonday / MyJobMag" buttons open that site's own search for the user's role and place in their own browser. Jobmigo reads nothing. Addresses use only role words and "Kenya", no personal data.

## In scope

1. **Reach tier** (`places.py`): `reach` 0 = in the person's town or country (Kenya); 1 = remote and open to Kenya (worldwide, Africa, EMEA, East Africa, or Kenya named); 2 = elsewhere in East Africa or Africa; 3 = unclear; 4 = limited to other countries (already `filtered`). Computed from the posting's location and `facts.place`, stored on the match.
2. **Default location:** a track with no locations uses Kenya when the account time zone is `Africa/Nairobi`. Nothing is saved to the track unasked.
3. **Order:** default sort "For you" = reach ascending, then posted date descending, then score. Other sorts: "Best fit" (score, then reach) and "Newest". Done in the engine query so paging is correct.
4. **Highlight best fits:** score 70+ get a "Best fit" badge and a "Top picks" row of up to 6 above the list (best fit within reach 0 or 1, newest first).
5. **Browse everything:** on-area postings below the match bar, or beyond the per-run cap, are stored as `state="listed"` (2,000-character snippet), capped at 1,500 per person, forgotten after 30 days. New "All jobs" view with server-side filters (text, reach/place, source, posted within, work mode, level, type, fit band), sort and paging (25 per page). Keeping a listed job works as keeping a match.
6. **More Kenyan sources:** Career Point Kenya RSS; wider Kenya company-board list; Google Jobs searches run "role + Kenya/Nairobi" first.
7. **"Search on" link row** (Fuzu, LinkedIn, OpenedCareer, BrighterMonday, MyJobMag) in the empty state and under the filters.
8. **Defaults for new accounts:** Kenyan sources first and ticked. Existing accounts' saved settings are untouched.

## Out of scope

Scraping any site marked "Not read". Browser extension import. Paid job-board partnerships. Changes to skill/role fit scoring. Digest wording. Salary-floor filtering. The unrelated `deploy/.env.production.example` change is never staged.

## Build loop

`workflow.stepReview: feature` (one review after all steps). No checkpoint commits. The user is asked before the final commit. Nothing is pushed.

## Build steps

- [ ] 1. **Branch and reach tier.** Cut `feature/kenya-first-job-search` from `origin/staging`. Add `places.reach()` and the default-location rule. *Done when* tests in `engine/tests/test_discovery.py` pass for Nairobi, Kenya-only, "Worldwide", "Africa", "US only", empty location, and a track with no locations.
- [ ] 2. **Storage.** Alembic migration adding `reach` (smallint, default 3) to `discovery_match`, allowing `state="listed"`, index on `(user_id, state, reach, posted_at)`. *Done when* migration up and down run on a scratch database and existing rows still load.
- [ ] 3. **Search stores more.** `_search` stores matches as now plus `listed` rows; reach saved on every row; Kenya fills the per-run cap first. *Done when* tests show a Kenyan 40-score job is listed and foreign jobs cannot push Kenyan ones out of the 50.
- [ ] 4. **Sources.** `careerpoint` RSS reader (same hardened path as `sources.myjobmag`: size cap, no DTD, link-host check); extended `KENYA_BOARDS`; Kenya-first Google Jobs queries; source name in engine and web types. *Done when* offline fixture tests parse a sample feed, reject a DOCTYPE feed and a wrong-host link, and Google Jobs requests are ordered Kenya first.
- [ ] 5. **Browse endpoint.** `GET /discovery/browse` with filters, sort, page and total, user-scoped. *Done when* tests cover each filter, paging totals, sort order across pages, and that another user's rows never appear.
- [ ] 6. **Web.** All jobs view, Top picks, sort, badges, "Search on" links. Pure rules in `web/src/lib/discovery-view.ts`; calls through `web/src/server/discovery/http.ts`. *Done when* Vitest covers sort/filter helpers and link building, and a manual run on the dev server shows Kenyan jobs first for a Kenya account.
- [ ] 7. **Verify.** Run the Verify command from `AGENTS.md`. *Done when* it passes in full. Then ask the user before committing.

## Files / areas

`engine/src/engine/discovery/{places,matching,service,sources,models,routes}.py`, `engine/src/engine/models.py`, a new `engine/alembic/versions/*`, `engine/tests/test_discovery.py` plus a new browse test file, `web/src/lib/discovery-{api,view}.ts`, `web/src/components/discovery/*`, `web/src/server/discovery/http.ts`, the Search route under `web/src/routes/_app/`, web tests.

## Data / contracts

- `discovery_match.reach` smallint not null default 3. `state` gains `listed`.
- `MatchOut` gains `reach` (0-4).
- `GET /discovery/browse?q&reach&source&days&workMode&level&jobType&fit&sort=foryou|fit|newest&page&size` returns `{items, total, page, pages}`. Same auth and user scoping as other discovery routes; bad values give the standard 422.
- `GET /discovery/matches` keeps its shape; `new` now orders by reach first.
- Source `careerpoint` added to the `SourceName` literal and web labels.

## Testing

Engine: pytest, offline, fixture feeds. Web: Vitest for pure helpers. Then the full Verify command. Not covered by automated tests, so reported as not verified until run: a real run against live feeds and the SerpApi key on staging.

## Notes for the AI

Never read the sites marked "Not read". Never stage `deploy/.env.production.example`. No AI attribution beyond the harness default. Do not push; do not touch `main`. Reuse the hardened feed pattern in `sources.myjobmag`. Keep personal data out of every outbound address.

## Open questions

1. Is `SERPAPI_API_KEY` set on the Contabo server? Without it, postings from the four big job boards (Fuzu, OpenedCareer, BrighterMonday and LinkedIn) appear only as "Search on" links. The free plan is 250 searches a month; broader Kenya coverage needs a paid plan.
2. Which extra Kenya-hiring companies for the board list? Default: try a candidate list at build time and add only those whose board answers, then report which.
3. Are 1,500 stored listings per person with 30-day retention acceptable?
