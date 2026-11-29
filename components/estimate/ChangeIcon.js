// Simple line drawings for the common accessibility changes, picked by the
// change type on a scope line. Decorative: the label always sits beside them.
const PATHS = {
  tub_to_shower: <><path d="M3 15h8v1a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" /><path d="M12 11l3 0m0 0V6a2 2 0 0 1 4 0" /><path d="M13 14l-.5 2M16 14v2M19 14l.5 2" /></>,
  curbless_shower: <><path d="M6 8V6a3 3 0 0 1 6 0" /><path d="M9 8h6" /><path d="M10 11v2M14 11v2M12 14v2" /><path d="M3 20h18" /></>,
  low_threshold_shower: <><path d="M6 8V6a3 3 0 0 1 6 0" /><path d="M9 8h6" /><path d="M10 11v2M14 11v2M12 14v2" /><path d="M3 20h4v-2h2v2h12" /></>,
  grab_bars: <><circle cx="5" cy="9" r="2" /><circle cx="19" cy="9" r="2" /><path d="M7 9h10" /><circle cx="19" cy="20" r="1" /><path d="M19 14v5" /><circle cx="19" cy="14" r="1" /></>,
  shower_seat: <><path d="M5 11h14v3H5z" /><path d="M7 14v6M17 14v6" /><path d="M5 5v6" /></>,
  comfort_toilet: <><path d="M5 4h4v8" /><path d="M5 12h13a5 5 0 0 1-5 4H9z" /><path d="M10 16l-1 4h6l-1-4" /><path d="M21 5v6m0-6l-2 2m2-2l2 2" /></>,
  wide_door: <><path d="M6 17V3h12v14" /><path d="M15 10h.01" /><path d="M4 21h16M4 21l2-2m-2 2l2 2m14-2l-2-2m2 2l-2 2" /></>,
  lever_hardware: <><circle cx="7" cy="12" r="3" /><path d="M10 11h9a1 1 0 0 1 0 2h-9" /></>,
  slip_floor: <><path d="M3 4h18v16H3z" /><path d="M3 12h18M12 4v16" /><path d="M6.5 8h.01M17.5 8h.01M6.5 16h.01M17.5 16h.01" /></>,
  lighting: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.500 10.900V15h7v-1.100A6 6 0 0 0 12 3z" /></>,
};

export const CHANGE_ICON_KEYS = Object.keys(PATHS);

export default function ChangeIcon({ type, size = 18 }) {
  if (!PATHS[type]) return null;
  return (
    <svg className="cx-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[type]}
    </svg>
  );
}
