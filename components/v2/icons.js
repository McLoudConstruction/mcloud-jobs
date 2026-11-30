// Line icons for the new layout.
const Svg = ({ children, ...props }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{children}</svg>
);
export const TodayIcon = p => <Svg {...p}><path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z" /></Svg>;
export const JobsIcon = p => <Svg {...p}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V4h8v3M3 13h18" /></Svg>;
export const CalendarIcon = p => <Svg {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></Svg>;
export const InboxIcon = p => <Svg {...p}><path d="M5 5h14l2 8v6H3v-6zM3 13h5l1.5 3h5L16 13h5" /></Svg>;
export const MoneyIcon = p => <Svg {...p}><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6.5 9.5v5M17.5 9.5v5" /></Svg>;
export const ContactsIcon = p => <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3.2 3.2 0 010 6M18 14.5c1.9.8 3 2.8 3 5.5" /></Svg>;
export const LibraryIcon = p => <Svg {...p}><path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.6-.8 2.4 15-3.6.8z" /></Svg>;
export const GearIcon = p => <Svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 00-2-1.2L14.3 3h-4.600l-.4 2.6a7 7 0 00-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 002 1.2l.4 2.6h4.600l.4-2.6a7 7 0 002-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" /></Svg>;
export const SearchIcon = p => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></Svg>;
export const PlusIcon = p => <Svg {...p} strokeWidth="2.4"><path d="M12 5v14M5 12h14" /></Svg>;
export const BellIcon = p => <Svg {...p}><path d="M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4" /></Svg>;
export const CameraIcon = p => <Svg {...p}><path d="M3 8h4l2-3h6l2 3h4v11H3z" /><circle cx="12" cy="13" r="3.5" /></Svg>;

export const PLACE_ICONS = { today: TodayIcon, jobs: JobsIcon, calendar: CalendarIcon, inbox: InboxIcon, money: MoneyIcon, contacts: ContactsIcon, library: LibraryIcon, settings: GearIcon };
