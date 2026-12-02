'use client';
// Shows as many of its rows as the space allows, whole rows only, and offers
// the rest behind one button.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const useSafeLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const BUTTON = 52;

// Cuts a paragraph after the last whole line that fits.
function clamp(row, limit, top) {
  const line = parseFloat(getComputedStyle(row).lineHeight) || 24;
  const lines = Math.floor((limit - (row.getBoundingClientRect().top - top)) / line);
  if (lines < 2) { row.style.display = 'none'; return; }
  row.style.display = '-webkit-box';
  row.style.webkitBoxOrient = 'vertical';
  row.style.webkitLineClamp = String(lines);
  row.style.overflow = 'hidden';
}

const reset = row => { row.style.display = ''; row.style.webkitBoxOrient = ''; row.style.webkitLineClamp = ''; row.style.overflow = ''; };

// prose: the rows are paragraphs, so the first one that does not fit is cut
// short instead of disappearing.
export default function Fit({ children, more, onMore, always = false, prose = false, className = '' }) {
  const box = useRef(null);
  const list = useRef(null);
  const [cut, setCut] = useState(false);

  useSafeLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !list.current) return;
      const rows = [...list.current.children];
      rows.forEach(reset);
      const space = box.current.clientHeight;
      const over = list.current.scrollHeight > space - (always ? BUTTON : 0) + 1;
      if (over) {
        const limit = space - BUTTON;
        const top = list.current.getBoundingClientRect().top;
        const first = rows.findIndex((r, i) => (i > 0 || prose) && r.getBoundingClientRect().bottom - top > limit + 1);
        if (first >= 0) {
          rows.slice(first + 1).forEach(r => { r.style.display = 'none'; });
          if (prose) clamp(rows[first], limit, top);
          else rows[first].style.display = 'none';
        }
      }
      setCut(over);
    };
    measure();
    document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(box.current);
    return () => watch.disconnect();
  });

  return (
    <div className={`ep-fit ${className}`} ref={box}>
      <div className="ep-fit-list" ref={list}>{children}</div>
      {(cut || always) && <button type="button" className="ep-link ep-more-btn" onClick={onMore}>{more}</button>}
    </div>
  );
}
