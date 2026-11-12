/** Inline stroke icons; no icon dependency, currentColor + 16px sidebar default. */
import type { ReactNode } from 'react';

function icon(path: ReactNode): (props: { size?: number; className?: string }) => ReactNode {
  return function Icon({ size = 16, className }: { size?: number; className?: string }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        {path}
      </svg>
    );
  };
}

export const BotsIcon = icon(
  <>
    <rect x="3" y="7" width="18" height="12" rx="3" />
    <path d="M9 7V5a3 3 0 0 1 6 0v2M8 12h.01M16 12h.01M9 16h6" />
  </>,
);

export const ProjectsIcon = icon(
  <>
    <path d="M4 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
    <path d="M8 12h8M8 16h5" />
  </>,
);

export const ApprovalsIcon = icon(
  <>
    <path d="M9 11l2 2 4-4" />
    <path d="M20 12a8 8 0 1 1-3.2-6.4" />
  </>,
);

export const AutomationsIcon = icon(
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 8v4l2.5 2" />
  </>,
);

export const AdminIcon = icon(
  <>
    <path d="M4 7h16M4 12h16M4 17h16" />
    <circle cx="9" cy="7" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="8" cy="17" r="1.6" fill="currentColor" stroke="none" />
  </>,
);

export const RefreshIcon = icon(
  <>
    <path d="M20 11a8 8 0 1 0-2.3 6" />
    <path d="M20 5v6h-6" />
  </>,
);

export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);

export const CloseIcon = icon(<path d="M6 6l12 12M18 6 6 18" />);

export const ChevronLeftIcon = icon(<path d="M15 6l-6 6 6 6" />);

export const ChevronRightIcon = icon(<path d="M9 6l6 6-6 6" />);

export const ChevronDownIcon = icon(<path d="M6 9l6 6 6-6" />);

export const SearchIcon = icon(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m16.5 16.5 4 4" />
  </>,
);

export const SendIcon = icon(
  <>
    <path d="M4 12 20 4l-4 16-4-6-8-2Z" />
    <path d="m12 14 4-4" />
  </>,
);

export const PlayIcon = icon(<path d="M7 5l12 7-12 7V5Z" />);

export const PauseIcon = icon(<path d="M8 5v14M16 5v14" />);

export const StopIcon = icon(<rect x="6" y="6" width="12" height="12" rx="2" />);

export const EditIcon = icon(
  <>
    <path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z" />
    <path d="m13.5 6.5 4 4" />
  </>,
);

export const LinkIcon = icon(
  <>
    <path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1.5 1.5" />
    <path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1.5-1.5" />
  </>,
);

export const CheckIcon = icon(<path d="m5 12 5 5L20 7" />);

export const XIcon = icon(<path d="M6 6l12 12M18 6 6 18" />);

export const ClockIcon = icon(
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 8v4l3 2" />
  </>,
);

export const AlertIcon = icon(
  <>
    <path d="M12 4 2.5 20h19L12 4Z" />
    <path d="M12 10v4M12 17h.01" />
  </>,
);

export const MemoryIcon = icon(
  <>
    <path d="M9 4a3 3 0 0 0-3 3v1a3 3 0 0 0-1 5.8V15a3 3 0 0 0 3 3h1v2h6v-2h1a3 3 0 0 0 3-3v-1.2A3 3 0 0 0 18 8V7a3 3 0 0 0-3-3H9Z" />
    <path d="M12 4v16M9 9h.01M15 9h.01M9 15h.01M15 15h.01" />
  </>,
);

export const CubeIcon = icon(
  <>
    <path d="M12 3 3 8v8l9 5 9-5V8l-9-5Z" />
    <path d="m3 8 9 5 9-5M12 13v8" />
  </>,
);

export const FileIcon = icon(
  <>
    <path d="M6 3h8l4 4v14H6V3Z" />
    <path d="M14 3v5h4M9 13h6M9 17h6" />
  </>,
);

export const BoardIcon = icon(
  <>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16M15 4v16" />
  </>,
);

export const ListIcon = icon(
  <>
    <path d="M8 6h13M8 12h13M8 18h13" />
    <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
  </>,
);

export const FilterIcon = icon(<path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" />);

export const SettingsIcon = icon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z" />
  </>,
);

export const ShieldIcon = icon(
  <>
    <path d="M12 3 5 6v5c0 4.4 3 8 7 10 4-2 7-5.6 7-10V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
  </>,
);

export const UserIcon = icon(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
  </>,
);

export const BotAvatarIcon = icon(
  <>
    <rect x="4" y="8" width="16" height="11" rx="3" />
    <path d="M12 4v4M9 13h.01M15 13h.01M9 16h6" />
  </>,
);

export const ArrowLeftIcon = icon(<path d="M19 12H5M11 6l-6 6 6 6" />);

export const ExternalIcon = icon(
  <>
    <path d="M14 4h6v6" />
    <path d="M20 4 11 13" />
    <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
  </>,
);

export const CopyIcon = icon(
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a1 1 0 0 1 1-1h9" />
  </>,
);

export const RefreshAllIcon = RefreshIcon;

export const InboxIcon = icon(
  <>
    <path d="M4 13h4l1.5 3h5L16 13h4" />
    <path d="M5 5h14l1 8v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5l1-8Z" />
  </>,
);

export const ZapIcon = icon(<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />);

export const BugIcon = icon(
  <>
    <circle cx="12" cy="13" r="5" />
    <path d="M12 8V5M8.5 9.5 6 7M15.5 9.5 18 7M7 13H3M21 13h-4M7.5 16.5 5 19M16.5 16.5 19 19" />
  </>,
);

export const DotIcon = icon(<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />);
