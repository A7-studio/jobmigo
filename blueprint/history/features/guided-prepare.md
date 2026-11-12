# Feature: Guided job page and background preparing

**From build-plan:** 41a (also covers 36)
**Status:** verified
**Branch:** feature/guided-prepare

## What was built

- Migration `0019_preparation.py`: `preparation` (one row per job: the track, status running, ready, needs_decision, needs_profile or failed, the step fit, kit or done, the fit band and a stable code).
- Engine `jobs/preparing.py`: starting a job's preparation runs the fit check and then the CV and letter in the background (at most three at once, one start per job guarded by a lock); a stretch or weak fit stops with `needs_decision` and goes on only when told `anyway`; no confirmed profile is `needs_profile`; failures keep a stable code and never the model's text; a restart marks running work as interrupted. Routes to start, read and list. Keeping a discovered job starts it.
- Web: the job page is one guided page (a banner for the work in progress or the one decision, then "How well you fit", "Your CV and cover letter", "Apply and keep track") instead of four tabs; opening a job nobody has looked at starts the work by itself; a step-by-step loader; corner notifications with a watcher that announces a job when its work finishes; pasting a link goes straight to the job page; "I'm interested" and "Not for me" on Today; the kind-of-work selector moved into a small "Not right?" link.

## Notes

- Seen live with the real models: preparing showed its steps, a weak fit stopped and asked, "Prepare anyway" wrote the CV and letter, the page showed Ready for you to review, and a corner message announced it.
- A restored `test_db.py`: it had been emptied by a faulty edit helper in the Google Jobs commit and its tests had stopped running.
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1781,"specSha256":"b95b47157d867e8d761e0c076641c1927d34816f4c0b01b783e8f71f044dc7a5","branch":"refs/heads/feature/guided-prepare","head":"161a495552cc9321161d2f713147595f5cd951c6","baseRef":"refs/heads/main","baseCommit":"8becc5488c5ec6b579e609a356ac96f155c6afae","sourceTree":"a979557cd2c41a82671ddb1fe1e2fd56f42209ae","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
