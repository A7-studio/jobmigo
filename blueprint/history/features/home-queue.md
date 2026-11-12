# Feature: Home as one queue

**From build-plan:** 41b (with the "Today" part of 9)
**Status:** verified
**Branch:** feature/home-queue

## What was built

- Today now opens with "Found a job you like?": paste a link and it reads the page, fills in the title and, when the title says it ("@Company" or "at Company"), the company, then saves and goes straight to the job page, which starts getting it ready. The kind-of-work choice and the location and posting text are tucked behind small links, and the button reads "Save and get this ready".
- "Your next steps" lists what needs the person, most time-sensitive first, each with one main button: follow-ups that are due (or "any news?" a week after applying with no date), applications ready to review, jobs that need a decision (stretch or weak fit), and work still being prepared. An empty queue says so kindly. "Jobs for you" (the daily search) sits below it.
- Pure rules in `queue-view.ts` and `splitTitle` in `jobs-view.ts`, both tested.

## Notes

- Seen live: the paste box, the queue (a due follow-up and an application ready to review), the filled-in company, and paste to job page to preparing. The test job added for the check was removed.
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1262,"specSha256":"87fb189ecb7edfbf024d66337cb0d90d209f1177684d997a3416ee36002d684b","branch":"refs/heads/feature/home-queue","head":"fc17e63bacbcf8d5a38bee34e5650867bf8a5c6c","baseRef":"refs/heads/main","baseCommit":"145e92ef18d92cb0563ddbfa64212bd49768bd69","sourceTree":"cf9ca301f344e1bf53455ecf1b3628d13558ad60","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
