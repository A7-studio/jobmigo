# Feature: Telegram job search (staff only)

**From build-plan:** 42 (new)
**Status:** verified by tests and against a real public channel page; not yet used in a browser
**Branch:** feature/telegram

## What was built

- Engine `telegram/`: reads only the public preview `https://t.me/s/<channel>` (no login, no Telegram account). The channel name is validated before it goes in an address, redirects are refused (a name that is not a public channel redirects), pages have a size cap and a 20 second deadline, and the posts are parsed with the standard HTML parser. Posts are filtered by the staff member's words and age, cleaned like any posting, and returned with the post link. Who posted: only the `@handle`, `t.me/handle` link or email the post itself shows, each with the post as its source; the channel itself, bots, invite links and Telegram's own addresses are left out; nothing is looked up or guessed. A channel that cannot be read gives one plain sentence and does not stop the others. Guests are refused.
- Web: `/admin/telegram`, for staff with `jobs.write` (admin and owner), checked on the server before the engine is reached. The channels and words are remembered in the browser. Each result shows the title, channel, age, matched words, the poster's handles and the post link. "Save as a job" fills in the title and a company only when the post says one, and saves the job with the first Telegram handle as a contact (source: the post).
- Nothing is stored until a job is saved; no recruiter list is kept.

## Notes

- Checked on a real public channel: 20 posts parsed with dates; a missing channel gives a clean error.
- Engine: ruff, mypy and the full suite pass. Web: lint, typecheck, build and 340 tests pass.
- Searching a channel's public page is read-only and uses what any visitor sees. Telegram's rules and the data protection law still apply to what is done with the handles; they are shown for the staff member to use, not collected.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1964,"specSha256":"3d26e0d2a3b7e2e83d56cedc1aa6422f8cfed88f6d5c6211b2358185eb17d4bf","branch":"refs/heads/feature/telegram","head":"d26f8e95ffff862e69c3e70249890d8000370fe7","baseRef":"refs/heads/main","baseCommit":"68fde6acc6b40c5ad2087cd7d37ef121755bc576","sourceTree":"c1a95458ee6aba4ca507856bb9399d9e8fae951a","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
