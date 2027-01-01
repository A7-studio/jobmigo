import type { ReactNode } from 'react'

export type IconName =
  | 'check'
  | 'x'
  | 'external'
  | 'sliders'
  | 'pencil'
  | 'trash'
  | 'more'
  | 'download'
  | 'refresh'
  | 'undo'
  | 'clock'
  | 'arrow-right'
  | 'search'
  | 'trophy'
  | 'file'
  | 'copy'
  | 'mail'
  | 'user-plus'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'bookmark'
  | 'bell'
  | 'plus'
  | 'pin'
  | 'briefcase'
  | 'layers'
  | 'gift'
  | 'moon'
  | 'help'
  | 'chat'
  | 'sign-out'

const PATHS: Record<IconName, ReactNode> = {
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" />,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  external: (
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  ),
  sliders: (
    <>
      <path d="M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  pencil: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
  trash: <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" />
    </>
  ),
  download: <path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />,
  undo: <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  'arrow-right': <path d="M5 12h14M13 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M20 20l-4-4" />
    </>
  ),
  copy: <path d="M9 9h11v11H9zM5 15V4h11" />,
  mail: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  'user-plus': (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0 1 12 0M18 8v6M15 11h6" />
    </>
  ),
  file: <path d="M7 3h7l4 4v14H7zM14 3v4h4M9.5 12h5M9.5 15h5" />,
  'chevron-left': <path d="M15 5l-7 7 7 7" />,
  'chevron-right': <path d="M9 5l7 7-7 7" />,
  'chevron-down': <path d="M6 9l6 6 6-6" />,
  bookmark: <path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z" />,
  pin: (
    <>
      <path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" />
      <circle cx="12" cy="10" r="2" />
    </>
  ),
  briefcase: <path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16" />,
  gift: (
    <path d="M5 12v8h14v-8M4 8h16v4H4zM12 8v12M12 8C8 8 7.500 4 9.500 4S12 8 12 8zM12 8c4 0 4.500-4 2.500-4S12 8 12 8z" />
  ),
  moon: <path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z" />,
  help: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M9.800 9.800a2.300 2.300 0 1 1 3.200 2.100c-.7.3-1 .8-1 1.600M12 16.200v.01" />
    </>
  ),
  chat: <path d="M4 5h16v11H11l-4 4v-4H4z" />,
  'sign-out': <path d="M10 5H5v14h5M15 8l4 4-4 4M19 12H9" />,
  layers: <path d="M12 4l8 4-8 4-8-4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4" />,
  trophy: (
    <path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6" />
  ),
}

/** One icon, in the same line style as the navigation. It is decorative: name the button. */
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
