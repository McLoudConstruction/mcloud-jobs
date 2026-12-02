'use client';
// A panel over the current section. It scrolls inside itself, holds focus, and
// gives focus back when it closes.
import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), textarea, select, summary, [tabindex="0"]';

export default function Sheet({ title, onClose, children }) {
  const panel = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus();
    const key = e => {
      if (e.key === 'Escape') { if (!panel.current?.querySelector('.cx-lightbox')) { e.preventDefault(); close.current(); } return; }
      if (e.key !== 'Tab' || !panel.current) return;
      const list = [...panel.current.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent);
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); before?.focus?.(); };
  }, []);
  return (
    <div className="ep-scrim" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ep-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <div className="ep-sheet-head"><strong>{title}</strong><button type="button" className="ep-link" onClick={onClose}>Close</button></div>
        <div className="ep-sheet-body">{children}</div>
      </div>
    </div>
  );
}
