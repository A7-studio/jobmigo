# Jobmigo autofill extension

Fills job application forms from the person's confirmed Jobmigo profile. The person
reviews every field and submits the form themselves. Scope: `../docs/autofill-extension.md`.

Supported now: Greenhouse (`boards.greenhouse.io`, `job-boards.greenhouse.io`,
`job-boards.eu.greenhouse.io`) and Lever (`jobs.lever.co`, `jobs.eu.lever.co`, apply
pages only) and Ashby (`jobs.ashbyhq.com`, `/application` pages).

## Develop

```bash
npm install
npm test            # adapter, API client, panel, manifest
npm run typecheck
JOBMIGO_URL=http://localhost:3000 npm run build
```

## Try it in Chrome

1. `npm run build` (the build talks to `JOBMIGO_URL`, default `http://localhost:3000`).
2. Chrome: `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick `dist/`.
3. In Jobmigo, Me, **Fill in forms for me**, **Make a connection code**. Click the extension icon and type it.
4. Open a Greenhouse application form. A panel appears; press **Fill this form**.

## Layout

- `src/adapters/common.ts`: shared label reading, dropdowns, filling, file attach.
- `src/adapters/greenhouse.ts`, `lever.ts`: find the form and the resume box per site.
- `src/site.ts`: picks the adapter for a page's host.
- `src/answers.ts`: which saved answer a field label gets, or why it is left empty.
- `src/panel.ts`: the in-page panel. `src/popup.ts`: connect and disconnect.
- `src/background.ts`: the only place that holds the token and calls the API.
- `tests/fixtures/`: saved real application pages. Add one per site or layout change.
