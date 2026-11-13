# Feature: Jobs for you as a grid

**From build-plan:** 41f
**Status:** verified
**Branch:** feature/jobs-grid

## What was built

- Today uses the width of the screen. "Jobs for you" is a grid of one, two or three columns by width, inside an area that scrolls by itself (70 percent of the screen height), so the rest of Today is never pushed away. 12 jobs a page, with previous and next controls and "Page 1 of 7"; a new page starts at the top of the grid.
- A search box (every word typed must appear in the role, company, place or reasons), filters for fit (strong, good, possible), when it was posted (any time, 3 or 7 days) and where it came from, an order (best match or newest), a "Clear filters" link, and a line saying "Showing 1-12 of 78" (and how many there are in all when filters narrow it) that is announced to screen readers.
- Pure rules in `discovery-view.ts` (`filterMatches`, `sortMatches`, `sourcesIn`, `paginate`, `fitBand`), tested. Cards are the same height in a row, with their actions at the bottom and two reasons at most. The paste box and next steps stay in a narrower column.

## Notes

- Seen live at a wide size: three columns, 12 cards, its own scroll area, pages, and the search narrowing 78 jobs to 10 with "(78 in all)".
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1315,"specSha256":"80971277b3d48862bb4470482725d5d9d7829abe50cf4624d570fa6a5c2df103","branch":"refs/heads/feature/jobs-grid","head":"dc45d45b9930a848f5439eeb200f199bb3c3e2e8","baseRef":"refs/heads/main","baseCommit":"a524f09a34d5d29677d5313c5f90c89a71513586","sourceTree":"2107b78deb684b3d71f164c0a993c3d798983a2d","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
