# Fix: Guided server settings script

**Type:** Fix
**Status:** verified
**Branch:** feature/server-env-setup-script

## Why

Filling `deploy/.env.production` by hand on a new server is easy to get wrong.

## What changes

`deploy/setup-env.sh` asks for each setting in plain words, generates the database
password and the two shared secrets, hides typed keys, checks formats, and writes the file
readable only by its owner. Running it again keeps what is there (Enter keeps a value) and
never regenerates a secret. `docs/ci-cd.md` points to it.

## Verify

`web/tests/setup-env.test.ts`: a fresh run, a second run, a refused Paystack test key, and
`deploy.sh --dry-run` accepting the written file.
