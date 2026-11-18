const GREENHOUSE = [
  'https://boards.greenhouse.io/*',
  'https://job-boards.greenhouse.io/*',
  'https://job-boards.eu.greenhouse.io/*',
]

/** @param {string} base the Jobmigo site this build talks to, without a trailing slash */
export const makeManifest = (base) => ({
  manifest_version: 3,
  name: 'Jobmigo autofill',
  version: '0.1.0',
  description:
    'Fill job application forms from your confirmed Jobmigo profile. You review and submit.',
  permissions: ['storage'],
  host_permissions: [`${base}/*`],
  background: { service_worker: 'background.js', type: 'module' },
  action: { default_popup: 'popup.html', default_title: 'Jobmigo autofill' },
  content_scripts: [
    { matches: GREENHOUSE, js: ['content.js'], run_at: 'document_idle' },
  ],
})
