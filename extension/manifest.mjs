const GREENHOUSE = [
  'https://boards.greenhouse.io/*',
  'https://job-boards.greenhouse.io/*',
  'https://job-boards.eu.greenhouse.io/*',
]

// Lever's form lives on the /apply page of a posting, so nothing else is matched.
const LEVER = [
  'https://jobs.lever.co/*/apply*',
  'https://jobs.eu.lever.co/*/apply*',
]

// Where Lever goes after a form is submitted.
const LEVER_THANKS = [
  'https://jobs.lever.co/*/thanks*',
  'https://jobs.eu.lever.co/*/thanks*',
]

// Ashby's form lives on the /application page of a posting.
const ASHBY = ['https://jobs.ashbyhq.com/*/application*']

const ICONS = {
  16: 'icons/icon-16.png',
  32: 'icons/icon-32.png',
  48: 'icons/icon-48.png',
  128: 'icons/icon-128.png',
}

/**
 * @param {string} base the Jobmigo site this build talks to, without a trailing slash
 * @param {boolean} queue the private build with the apply queue; never sent to the store
 */
export const makeManifest = (base, queue = false) => ({
  manifest_version: 3,
  name: queue ? 'Jobmigo autofill (private)' : 'Jobmigo autofill',
  version: '0.1.0',
  description:
    'Fill job application forms from your confirmed Jobmigo profile. You review and submit.',
  icons: ICONS,
  homepage_url: base,
  permissions: ['storage'],
  host_permissions: [`${base}/*`],
  background: { service_worker: 'background.js', type: 'module' },
  action: {
    default_popup: 'popup.html',
    default_title: 'Jobmigo autofill',
    default_icon: ICONS,
  },
  content_scripts: [
    {
      matches: [
        ...GREENHOUSE,
        ...LEVER,
        ...ASHBY,
        ...(queue ? LEVER_THANKS : []),
      ],
      js: ['content.js'],
      run_at: 'document_idle',
    },
    // Lets the Apply page on our own site start the queue.
    ...(queue
      ? [
          {
            matches: [`${base}/*`],
            js: ['bridge.js'],
            run_at: 'document_idle',
          },
        ]
      : []),
  ],
})
