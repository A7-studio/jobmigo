# Apply queue (private)

Goes through the jobs that have a CV ready, one by one: opens the posting, fills the form,
attaches the CV, and moves to the next job. **The person checks and submits every form.**
Nothing in the code submits a form, and a test fails if that changes.

## Who can see it

Only staff with the `apply_queue.use` permission, which only the `owner` role has. For
everyone else, other staff included, the page and every call answer "not found" and Today
shows nothing. The extension part exists only in a private build: the normal build and the
store package contain none of its code (`extension/tests/build.test.ts`).

To open it to more people later: give the permission to more roles, or remove the check in
`web/src/server/apply-queue.ts`, and decide whether the store build should include it.

## Set up

1. The account needs the `owner` role, and a paid pass (attaching a CV is part of a pass).
2. Build the private extension:

   ```bash
   cd extension && APPLY_QUEUE=1 JOBMIGO_URL=https://usejobmigo.com npm run build
   ```

3. In Chrome open `chrome://extensions`, turn on Developer mode, press **Load unpacked** and
   choose `extension/dist`. Turn the normal Jobmigo extension off, or both will show a panel.
4. Connect it from Settings with a connection code.

`npm run release` writes to the same `dist` folder, so run the private build again after it.

## Use

1. Open **Today**, then **Open the queue**, then **Start applying**.
2. Press Apply on the posting. On a Greenhouse, Lever or Ashby form the extension fills it.
   If the page does not name both the company and the job title, it asks first.
3. Check the form and submit it. Press **I submitted it, next job**, or **Skip for now**.
4. On any other form, fill it by hand and use the same buttons in the extension's popup.

## How it works

- The queue is the saved jobs with a CV and an address, best fit first. A CV with statements
  to fix is listed but cannot start (`engine/src/engine/jobs/apply_queue.py`).
- Confirming a form stores its address on the job (`job.apply_url_key`). The existing calls
  for the CV, drafted answers and "mark as applied" then find the job from the form's page.
- Filling the same job again in one period does not use another autofill.
- The extension keeps the current job in `chrome.storage.session`, so closing Chrome ends it.
