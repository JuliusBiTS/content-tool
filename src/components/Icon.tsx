/**
 * One icon set for the whole app: 24px grid, 1.75 stroke, round joins. Emoji
 * and symbol characters look different on every device — these do not.
 */
import type { MediaKind } from '../lib/types'

const PATHS = {
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  playCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.6v6.8l5.4-3.4z" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2.1 4.9-4.9 2.1 2.1-4.9z" />
    </>
  ),
  library: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
    </>
  ),
  list: <path d="M9 6.5h11M9 12h11M9 17.5h11M4 6.5h.01M4 12h.01M4 17.5h.01" />,
  listPlus: <path d="M4 6.5h13M4 12h9M4 17.5h7M18 13.5v7M14.5 17h7" />,
  history: (
    <>
      <path d="M3.6 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5" />
      <path d="M3.5 3.5v5h5M12 7.5V12l3 2" />
    </>
  ),
  chart: <path d="M4 20.5h16M6.5 17v-5M12 17V6M17.5 17v-8" />,
  user: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.5 20.5c1-3.9 4-5.8 7.500-5.800s6.5 1.9 7.5 5.8" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 19.5c.8-3.3 3.4-5 6.500-5s5.7 1.7 6.500 5M15.5 5.3a3.5 3.5 0 0 1 0 6.4M17.8 14.9c1.9.7 3.2 2.2 3.700 4.600" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  back: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  forward: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  up: <path d="m5.5 14.5 6.5-6.5 6.5 6.5" />,
  down: <path d="m5.5 9.5 6.5 6.5 6.5-6.5" />,
  refresh: <path d="M20 12a8 8 0 1 1-2.4-5.7M20 3.5V8h-4.5" />,
  grip: <path d="M6 9.5h12M6 14.5h12" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth="2.8" />,
  pencil: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4" />,
  link: <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.4l1-1" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  share: <path d="M12 15V3.5M7.5 7.5 12 3.500l4.5 4M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />,
  film: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.500h4.5M16 14.500h4.5" />
    </>
  ),
  tv: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="3" />
      <path d="m8 3.500 4 3.500 4-3.5" />
    </>
  ),
  bloom: (
    <>
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 9.5C9 7 9.500 3.500 12 3.500S15 7 12 9.500ZM14.500 12c2.500-3 6-2.500 6 0s-3.500 3-6 0ZM12 14.500c3 2.500 2.500 6 0 6s-3-3.500 0-6ZM9.500 12c-2.500 3-6 2.500-6 0s3.500-3 6 0Z" />
    </>
  ),
  book: <path d="M12 6.5C10 5 7.500 4.500 4 4.800v13.7c3.500-.3 6 .2 8 1.700 2-1.500 4.500-2 8-1.700V4.800c-3.500-.3-6 .2-8 1.700zm0 0v13.7" />,
  layers: <path d="m12 3.500 9 4.5-9 4.5L3 8zM3.5 12.5 12 17l8.5-4.5M3.5 16.500 12 21l8.500-4.500" />,
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M9 9h.01M15 15h.01M12 12h.01M15 9h.01M9 15h.01" strokeWidth="2.600" />
    </>
  ),
  signal: <path d="M5 19a9.900 9.900 0 0 1 0-14M19 5a9.900 9.900 0 0 1 0 14M8.5 15.500a5 5 0 0 1 0-7M15.500 8.500a5 5 0 0 1 0 7M12 12h.01" />,
  star: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />,
} as const

export type IconName = keyof typeof PATHS

/** shapes that read better filled */
const FILLED: IconName[] = ['play']

export function Icon({
  name,
  size = '1.15em',
  filled,
  className,
}: {
  name: IconName
  size?: number | string
  filled?: boolean
  className?: string
}) {
  const solid = filled ?? FILLED.includes(name)
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={solid ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={'inline-block shrink-0 align-[-0.18em] ' + (className ?? '')}
    >
      {PATHS[name]}
    </svg>
  )
}

export const KIND_ICON: Record<MediaKind, IconName> = {
  series: 'tv',
  movie: 'film',
  anime: 'bloom',
  book: 'book',
  manga: 'layers',
}
