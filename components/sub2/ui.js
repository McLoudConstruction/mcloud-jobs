'use client';
// Small pieces shared by the redesigned sub portal screens.
import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';

export function Section({ title, action, children, id }) {
  return (
    <section id={id}>
      <div className="sb-h2"><h2>{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export function Rows({ items, empty }) {
  if (!items.length) return empty ? <p className="sb-empty">{empty}</p> : null;
  return <ul className="sb-rows">{items}</ul>;
}

export function Row({ href, onClick, kind, red, title, meta, money, state, tone, expanded }) {
  const body = (
    <>
      {kind ? <span className={`sb-kind${red ? ' red' : ''}`}>{kind}</span> : null}
      <span className="sb-main">{title}</span>
      {meta ? <span className="sb-meta">{meta}</span> : null}
      {money || state ? (
        <span className="sb-side">
          {money ? <span className="sb-money">{money}</span> : null}
          {state ? <span className={`sb-state ${tone || ''}`}>{state}</span> : null}
        </span>
      ) : null}
    </>
  );
  if (href) return <Link className="sb-row" href={href}>{body}</Link>;
  if (onClick) return <button type="button" className="sb-row" onClick={onClick} aria-expanded={expanded}>{body}</button>;
  return <div className="sb-row">{body}</div>;
}

export function Segmented({ label, options, value, onChange, disabled }) {
  return (
    <div className="sb-seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Dialog({ title, onClose, children }) {
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement;
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = 'hidden';
    box.current?.focus();
    const key = e => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select,textarea')];
      if (!all.length) return;
      const first = all[0];
      const last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); html.style.overflow = before; opener?.focus?.(); };
  }, []);
  return (
    <div className="sb-scrim" onMouseDown={e => { if (e.target === e.currentTarget) close.current(); }}>
      <div className="sb-dialog" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// A yes or no question in the reader's language.
export function useConfirm(t) {
  const [ask, setAsk] = useState(null);
  const confirm = useCallback((message, yes) => new Promise(resolve => setAsk({ message, yes, resolve })), []);
  const done = answer => { ask.resolve(answer); setAsk(null); };
  const node = ask ? (
    <Dialog title={ask.yes || t('yes')} onClose={() => done(false)}>
      <p>{ask.message}</p>
      <div className="sb-actions">
        <button type="button" className="sb-btn primary" onClick={() => done(true)}>{ask.yes || t('yes')}</button>
        <button type="button" className="sb-btn" onClick={() => done(false)}>{t('cancel')}</button>
      </div>
    </Dialog>
  ) : null;
  return [confirm, node];
}

// A hidden file input behind a real button.
export function FileButton({ children, onFiles, accept, multiple, disabled, className = 'sb-btn', capture }) {
  return (
    <label className={`${className} sb-file`} aria-disabled={disabled || undefined}>
      {children}
      <input type="file" accept={accept} multiple={multiple} capture={capture} disabled={disabled}
        onChange={e => { const list = Array.from(e.target.files || []); e.target.value = ''; if (list.length) onFiles(list); }} />
    </label>
  );
}

export function Icon({ name }) {
  const paths = {
    today: <><rect x="4" y="5" width="16" height="15" rx="1.5" /><path d="M4 10h16M9 3v4M15 3v4M9 15l2 2 4-4" /></>,
    work: <path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" />,
    schedule: <><rect x="4" y="5" width="16" height="15" rx="1.5" /><path d="M4 10h16M9 3v4M15 3v4M8 14h2M14 14h2M8 17h2" /></>,
    pay: <><rect x="3" y="6" width="18" height="12" rx="1.5" /><circle cx="12" cy="12" r="2.6" /><path d="M6 9v6M18 9v6" /></>,
    messages: <path d="M4 5h16v11H9l-5 4V5z" />,
    bell: <path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 20a2 2 0 004 0" />,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M10.3 3h3.4l.5 2.5 1.6.9 2.4-.8 1.7 3-1.9 1.7v1.9l1.9 1.7-1.7 3-2.4-.8-1.6.9-.5 2.5h-3.4l-.5-2.5-1.6-.9-2.4.8-1.7-3 1.9-1.7v-1.9L4.1 8.6l1.7-3 2.4.8 1.6-.9z" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
