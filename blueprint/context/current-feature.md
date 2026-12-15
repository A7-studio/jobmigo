# Feature: Honest scores and a job page that leads to the CV

**From build-plan:** none (from the UI/UX review, 2026-12-16)
**Build attempt:** 1
**Branch:** `feature/honest-scores` (cut from `feature/today-redesign` at `963edde`, which it builds on; release via staging after that branch, then a pull request to `main`)
**Status:** BUILT (2026-12-16). Verify passed; committed. Changes from the plan are listed under "As built".

## Goal

A person can trust the list on Today: a "Strong match" is rare and real, and the jobs they cannot take are gone. When they open a job, the first thing they see is the one button that gets their CV and letter ready, which is where a pass pays for itself.

## What we found (local data and code, 2026-12-16)

1. **The page contradicts the landing page.** The landing page says "A clear verdict, never a made-up percentage". Today shows a ring with `100` and "100 percent" on most rows.
2. **Scores pile up at the top.** `matching.score_for` adds 55 for the title, 5 per skill up to 30, 20 if a skill is in the title, 30 for the person's own words and 12 for being near, then caps at 100. A title match with "React, Next.js, Node" in the title already reaches 105. Of the 148 jobs left to decide, **101 (68%) say "Strong match" and 18 say 100**, including on-site jobs in San Ramon, CA and Menlo Park, CA.
3. **Old matches are never scored again.** A search skips a job it already holds (`service.py`, by `dedupe_key`), so jobs found before the place rules (`outside_reach`, `tied_abroad`) and the entry-level cap keep their old score and place. 146 of the 148 show "Place not stated". Run through today's rules, **94 of the 148 (64%) would be set aside** as only open to people in the USA, Latin America, Europe and so on.
4. **Some places still slip through today's rules:** "Remote, USA", "Remote - United States", "Remote, Florida", "Remote - Europe or Remote America", "US Only" when it comes as a location. US state codes ("San Ramon, CA", "Laurel, MD") are not read as the USA.
5. **The job page buries the paid step.** On a phone, the first screen is the title and 8 checkboxes ("I could do this job (React Native)", one per track, from `CouldDo`). "Get this ready for me" comes after them. Then the fit check and the CV each ask for the track again with their own picker.

## In scope

### 1. Score that means something (engine)

Replace the add-and-cap sum with parts that each have a ceiling, so 100 needs everything to line up:

| Part | Up to | How |
|---|---|---|
| Role | 40 | how close the title is to a target role (`_role_fit` × 40) |
| Skills | 25 | 5 per track skill in the title or text, up to 5 skills; a skill in the title counts double, still within 25 |
| Place | 20 | in their country 20, remote and open to them 16, elsewhere in Africa 10, not stated 6 |
| Level | 10 | the title's level matches the track (senior for a senior track) 10, no level stated 6, one step off 3 |
| Fresh | 5 | posted in the last 7 days 5, 8-21 days 3, older or unknown 0 |

- The person's own words in the title still count, as role evidence (they can lift Role to its ceiling, never past it).
- Below 30 is still not a match. The entry-level cap at 49 and the "limited to a region" minus 15 stay.
- Bands stay at 70 and 50 so the filters and tests keep their meaning. Expected spread for the current data: about 15-25% Strong, not 68%.
- The reasons list keeps its words; each part that scores adds its reason as today.

### 2. Places (engine)

- "Remote" followed by one country, state or region that is not the person's ("Remote, USA", "Remote - United States", "Remote, Florida", "Remote - Europe or Remote America") is outside their reach, unless the text also says the person's country, Africa, EMEA or worldwide.
- US state codes and names after a town ("San Ramon, CA", "Laurel, MD", "Roanoke, TX") read as the USA. Same for Canadian provinces.
- "US Only", "USA only", "EU only" in the location are outside reach.

### 3. Score the old matches again (engine)

- After each search run, and once by a migration-free command, re-score every match still in **To decide** with today's rules, from the stored title, location and description. Update score, reasons, reach and, when a rule now removes it, move it to **Filtered out** with the reason. Kept, skipped and filtered matches are left alone.
- Admin can run it for everyone from the staff tools (`POST /internal/discovery/rescore`); the daily search runs it for each person after their search.

### 4. What the list shows (web)

Decision 1 below picks one of:

- **A. Words first (recommended):** the ring shows the band word in the middle ("Strong", "Good", "Possible") with the ring filled to the score, and the number only in the tooltip and the drawer ("82 of 100"). The landing page line stays true.
- **B. Keep the number**, and change the landing page line to "a score you can check, with the reasons beside it".

### 5. Job page leads with the CV (web)

- **Top of the page:** title, company, place, then one block: the fit band from Today when the job came from there, and the primary button "Get my CV and letter ready" (today's `PrepareBanner` start, which checks fit first). The allowance line under it: "Uses 1 fit check and 1 CV. You have 12 and 5 left."
- **One track for the page.** The best track is chosen for the job (the match's track when it came from Today, else the one with the most title words in common). It shows as "For your **Full-stack** track · change", and the fit check and the CV both use it. The two separate track pickers go.
- **The 8 checkboxes move** into a closed "Use this job in your job study" section at the bottom of the page, shown only to people with a Pro pass (it feeds the Pro job study). "This is a job. Not right?" moves into the same footer as "Wrong kind of work?".
- On a phone, the title, the band and the primary button fit on the first screen at 375 × 812.
- When the free CV is used up, the primary button reads "Upgrade to write this CV" and goes to billing with this job remembered, so payment brings them back here.

## As built (differences from the plan)

- **Place points:** the same town 20, the same country 17, remote and open to you 15, elsewhere in Africa 10, not stated 4, out of reach 0. A town beats the country, as before.
- **Level points:** the same level 10, no level stated 5, one step off 3, any other 0; 7 when the track's roles name no level (0 for entry level).
- **Scores need a column:** migration `0041` adds `discovery_match.parts` (JSON). The plan said no migration; the drawer needs the parts stored.
- **Re-scoring without a staff button:** each person's jobs to decide are scored again after every search, and once on their own the first time Today lists jobs stored without parts. So every account is cleared on its first visit after the release, and no internal endpoint was added.
- **US states:** already set aside by the existing "only open to people in" rule, so no state table was added. The fix was that "Remote, USA" no longer counted as open just for saying "remote".
- **Fit band on the job page** (for jobs that came from Today) is not built; the job page shows the CV block and the track.
- **Local result:** 148 jobs to decide became 51 (300 now under Filtered out, with reasons), none at 100. 34 of the 51 are Strong, and 32 of those are in Kenya or remote and open to Kenya; the plan's guess of 15-25% Strong was for the list before the out-of-reach jobs left.

## Out of scope

AI fit check wording and logic. Pricing and billing copy (its own task). The Today daily cap. New sources. Showing the score parts as a chart.

## Build steps

- [x] 1. **Places.** Remote-plus-country, state codes and "only" locations. *Done when* tests cover each example from finding 4 as outside reach, and "Remote, Kenya or US", "EMEA, USA" and "Worldwide" stay in.
- [x] 2. **Score parts.** New `score_for` sum with ceilings. *Done when* tests show the San Ramon example under 70, a Nairobi senior full-stack job with 5 skills, posted this week, at 90 or more, a title-only match with no skills under 50, and the entry cap still holds.
- [x] 3. **Re-score.** `rescore_open(user_id)` after each run and an internal endpoint for all. *Done when* a test shows a stored "USA" match moved to Filtered out with its reason, a kept match untouched, and scores updated; and locally the 148 drop to about 54.
- [x] 4. **List display** (A or B). *Done when* Vitest covers the ring's words and the tooltip number, and the landing page copy matches what the list shows.
- [x] 5. **Job page.** Primary block, one track, job study moved, upgrade path. *Done when* Vitest covers the block for a fresh job, a used-up allowance and a guest, and the browser shows the button on the first screen at 375 px and 1440 px.
- [x] 6. **Verify.** The Verify command from `AGENTS.md` in full, a look at Today and a job locally in light and dark, then ask before committing.

## Data / contracts

- No migration. `MatchOut` keeps `score`; it may gain `parts: {role, skills, place, level, fresh}` for the drawer if decision 2 is yes.
- `POST /internal/discovery/rescore` (staff only, behind the internal key) returns counts: rescored, moved to filtered.
- The job page reads the match's track through the existing `preparation.trackId`, else picks one in the web app; no new engine call.

## Testing

Engine: pytest offline with made-up postings shaped like the examples above. Web: Vitest static render. Browser check at 375 px and 1440 px, light and dark. Use made-up data in tests and screenshots.

## Notes for the AI

Do not stage `deploy/.env.production.example` or `docs/title-focus-improvements.md`. No AI attribution trailers in commits (the user's rule). Never push to `main`. Ask before committing.

## Decisions (2026-12-16)

1. List display: **words first**, with the number only in the tooltip and the drawer.
2. The drawer **shows the score parts** (`MatchOut.parts`).
3. Job study checkboxes: **Pro only**, in a closed section at the bottom.
4. Re-scoring **moves** jobs that today's rules remove to Filtered out, with the reason.
