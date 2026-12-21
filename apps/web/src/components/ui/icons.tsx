// Small stroke icons (16px grid, currentColor). Decorative: always pair with text or an aria-label.
import type { ReactNode } from 'react';

function Svg({ children, className = 'size-4' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

type P = { className?: string };
export const IconPlay = (p: P) => <Svg {...p}><path d="M4 2.5v11L13 8z" /></Svg>;
export const IconUp = (p: P) => <Svg {...p}><path d="M4 10l4-4 4 4" /></Svg>;
export const IconDown = (p: P) => <Svg {...p}><path d="M4 6l4 4 4-4" /></Svg>;
export const IconPlus = (p: P) => <Svg {...p}><path d="M8 3v10M3 8h10" /></Svg>;
export const IconClose = (p: P) => <Svg {...p}><path d="M4 4l8 8M12 4l-8 8" /></Svg>;
export const IconCheck = (p: P) => <Svg {...p}><path d="M3 8.5l3 3 7-7" /></Svg>;
export const IconDuplicate = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" />
    <path d="M10.5 3V2.8A1.3 1.3 0 009.2 1.5H3A1.5 1.5 0 001.5 3v6.2a1.3 1.3 0 001.3 1.3H3" />
  </Svg>
);
export const IconTrash = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 4.5h11M6.5 4.5V3h3v1.5M4 4.5l.7 9h6.6l.7-9" />
  </Svg>
);
export const IconSearch = (p: P) => (
  <Svg {...p}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14" />
  </Svg>
);
export const IconDownload = (p: P) => <Svg {...p}><path d="M8 2v8.5M4.5 7L8 10.5 11.5 7M2.5 13.5h11" /></Svg>;
export const IconUpload = (p: P) => <Svg {...p}><path d="M8 11V2.5M4.5 6L8 2.5 11.5 6M2.5 13.5h11" /></Svg>;
export const IconSave = (p: P) => (
  <Svg {...p}>
    <path d="M3 2.5h8l2.5 2.5v8.5h-11z" />
    <path d="M5 2.5v3.5h5V2.5M5 13.5V9.5h6v4" />
  </Svg>
);
export const IconLock = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 015 0v2" />
  </Svg>
);
export const IconExternal = (p: P) => <Svg {...p}><path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M11.5 9.5v4h-9v-9h4" /></Svg>;
export const IconLink = (p: P) => (
  <Svg {...p}>
    <path d="M6.8 9.2a2.6 2.6 0 003.7 0l2.2-2.2a2.6 2.6 0 00-3.7-3.7l-.9.9M9.2 6.8a2.6 2.6 0 00-3.7 0L3.3 9a2.6 2.6 0 003.7 3.7l.9-.9" />
  </Svg>
);
export const IconSound = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 6v4h2.5l3.5 3V3L5 6H2.5zM11 5.5a3.5 3.5 0 010 5M12.8 3.6a6 6 0 010 8.8" />
  </Svg>
);
export const IconMuted = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 6v4h2.5l3.5 3V3L5 6H2.5zM11 6l3.5 4M14.5 6L11 10" />
  </Svg>
);
export const IconMenu = (p: P) => <Svg {...p}><path d="M2.5 4h11M2.5 8h11M2.5 12h11" /></Svg>;
export const IconCoin = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="6" />
    <path d="M8 5v6" />
  </Svg>
);
