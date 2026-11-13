# Feature: Quiet actions on the job page and the Jobs list

**From build-plan:** 41g
**Status:** verified
**Branch:** feature/job-page-icons

## What was built

- The job page: Check again, Write again, Cancel an edit, Dismiss a copied text, Clear the date and Not for me are icons with their names (written next to the icon where a question is being asked, so the choice stays clear); edit and remove on each CV line and remove on a skill use a lighter "ghost" style (no border, faint until hovered or focused); "Not yet" is a quiet link. The labelled buttons left are the next steps: the CV and cover letter tabs, Download PDF, Open the posting and apply, and Save notes.
- The Jobs list: each job has one labelled Open and icons for the original posting, the text we saved, dismiss or restore, and delete. The three loose text links under each job ("Read the text we saved", "Open", "Open the original posting") are gone.
- `components/ui` gained a ghost style and a document icon.

## Notes

- Seen live: the Jobs list rows with one Open and four icons, and the job page. The statement icons were not checked up close.
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1182,"specSha256":"274adf0b2d334b7fc8691758b32016858be1e5c7e79298170603cf3bd2bf6223","branch":"refs/heads/feature/job-page-icons","head":"9803f43171580eb2fc0ed22db159ee359bacfa28","baseRef":"refs/heads/main","baseCommit":"4f94c6a939e0f9246b6fe8ed70b23e82d3eb5b50","sourceTree":"4d90986aa4d84dcf2d2c127422c052300cecaf04","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
