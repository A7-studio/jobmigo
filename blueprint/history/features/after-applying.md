# Feature: After applying

**From build-plan:** 41d
**Status:** verified
**Branch:** feature/after-applying

## What was built

- Applying sets a follow-up for a week later unless the person already chose a day, so nobody has to remember (`stageChange`).
- On Today, a follow-up that is due (or a week since applying with no news) shows the answers right there: Got an interview, Rejected, Still waiting (look again in a week), and Open. No page change needed.
- Moments worth marking, shown at the top of the page, never taking focus and going by themselves: the first application (warm, no confetti), an interview and an offer (confetti, switched off for reduced motion) and a rejection (a kind word, no cheer, no exclamation). Pure rules in `moments.ts`, tested; also fired from the Track step when the stage or outcome changes.
- A one-line week summary on Today ("This week: 2 applications sent, 1 interview going.").
- Google Jobs: a place it does not know (for example "Nairobi, Kenya") is now asked in words instead of failing with a 400.

## Left for the pilot

The weekly recap and a mark for a careful application; they should follow what the first users respond to.

## Notes

- Seen live: the queue with the answers and the week line, and "Got an interview" showing the celebration and moving the job out of the queue. The test job used was restored to its earlier state afterwards.
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1455,"specSha256":"949694614b961b9f2f5ca8fd3d7583232b84762d5b1227948fb932efac07f0be","branch":"refs/heads/feature/after-applying","head":"7f429e9e4a595f6bfef16846614fed295f6b6d41","baseRef":"refs/heads/main","baseCommit":"f11d5b6acbdc1ae3ef552514f743f3fe2c972a79","sourceTree":"c562243536c6ce3b4be5612403bc760fc6d0fbaf","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
