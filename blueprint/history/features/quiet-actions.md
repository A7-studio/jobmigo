# Feature: Quiet actions

**From build-plan:** 41e
**Status:** verified
**Branch:** feature/quiet-actions

## What was built

- The rule: one labelled button for the next step on each screen or card; everything else is an icon people already know, with its name always available to screen readers and shown on hover and focus; rare actions behind one "more" icon; the first card of a list writes its actions out so the icons are learned once.
- `components/ui`: a small icon set in the navigation's line style, `IconButton` and `IconLink` (44 pixel targets, an accessible name that can name the item, and a short tip), and an accessible `ActionMenu` (opens on click, closes on Escape or a click elsewhere, arrow keys, returns focus).
- Applied to: the match cards on Today ("I'm interested", "Not for me" and the posting link), the Today header (Search now stays, Customise search becomes a settings icon), the follow-up answers (Got an interview stays, Rejected, Still waiting and Open become icons), the paste box (the secondary actions become quiet links), the Jobs list row (dismiss, restore, delete), and the CV statements (edit, remove) and the Word download.
- Only the best 10 matches show at first, with "Show more".

## Notes

- Seen live: Today went from 169 visible buttons to 76; the first match card shows labels, the queue shows one primary with icons beside it.
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1437,"specSha256":"ba6ac4c3d2248710ed372bdfe669b1943d2e826710ceb76d19a183f72d0396e7","branch":"refs/heads/feature/quiet-actions","head":"8943f460690821384c6ba7a2338b7bea3a86b545","baseRef":"refs/heads/main","baseCommit":"e07790397debd8141669e4a00c339d1154ffb39b","sourceTree":"8c0215d0b8651b7bc546df29f3dc1f74746fa3a8","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
