'use client';
import { useEffect, useRef, useState } from 'react';
import { formatMoney } from '../../lib/paymentTerms';
import { changeTypeLabel } from '../../lib/changeTypes';
import ChangeIcon from './ChangeIcon';

export const money = formatMoney;

// A total that counts to its new value, unless motion is turned down.
export function Money({ value, className }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return undefined;
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value; setShown(value); return undefined;
    }
    let frame;
    const began = performance.now();
    const step = now => {
      const t = Math.min(1, (now - began) / 450);
      const next = t === 1 ? value : Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      from.current = next; setShown(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className={className}><span aria-hidden="true">{money(shown)}</span><span className="cx-sr">{money(value)}</span></span>;
}

export function Photo({ url, caption, small }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const close = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  return (
    <figure className={small ? 'cx-photo cx-photo-small' : 'cx-photo'}>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Open photo${caption ? `: ${caption}` : ''}`}>
        <img src={url} alt={caption || 'Project photo'} loading="lazy" />
      </button>
      {caption && <figcaption>{caption}</figcaption>}
      {open && (
        <div className="cx-lightbox" role="dialog" aria-modal="true" onClick={() => setOpen(false)}>
          <img src={url} alt={caption || 'Project photo'} />
          <button type="button" className="cx-btn">Close</button>
        </div>
      )}
    </figure>
  );
}

// One line of work: plain words first, details on tap.
function Line({ line, index, onOpen, extra }) {
  const more = line.detail || line.note || line.photos.length || line.swatches.length || extra;
  const head = (
    <>
      <span className="cx-num">{String(index + 1).padStart(2, '0')}</span>
      <span className="cx-line-text">
        {line.text}
        {changeTypeLabel(line.changeType) && <span className="cx-chip"><ChangeIcon type={line.changeType} />{changeTypeLabel(line.changeType)}</span>}
        {line.photos.length > 0 && <span className="cx-chip">{line.photos.length} photo{line.photos.length > 1 ? 's' : ''}</span>}
        {extra?.props?.count > 0 && <span className="cx-chip">{extra.props.count} message{extra.props.count > 1 ? 's' : ''}</span>}
      </span>
      {line.amount !== null && <span className="cx-line-amount">{money(line.amount)}</span>}
    </>
  );
  if (!more) return <li><div className="cx-line-head">{head}</div></li>;
  return (
    <li>
      <details onToggle={e => { if (e.currentTarget.open) onOpen?.(line); }}>
        <summary className="cx-line-head">{head}<span className="cx-caret" aria-hidden="true" /></summary>
        <div className="cx-line-body">
          {line.detail && <p>{line.detail}</p>}
          {line.note && <p className="cx-muted">{line.note}</p>}
          {line.photos.length > 0 && <div className="cx-photos">{line.photos.map((p, i) => <Photo key={i} url={p.url} caption={p.caption || 'Before'} />)}</div>}
          {line.swatches.length > 0 && <div className="cx-photos">{line.swatches.map((p, i) => <Photo key={i} url={p.url} caption={p.caption} small />)}</div>}
          {extra}
        </div>
      </details>
    </li>
  );
}

export function Lines({ lines, onOpen, renderExtra }) {
  if (!lines.length) return null;
  return <ul className="cx-lines">{lines.map((line, i) => <Line key={line.id || i} line={line} index={i} onOpen={onOpen} extra={renderExtra?.(line)} />)}</ul>;
}

export function Section({ id, kicker, title, children }) {
  return (
    <section id={id} className="cx-section" aria-labelledby={`${id}-title`}>
      {kicker && <p className="cx-kicker">{kicker}</p>}
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

export function videoEmbed(url) {
  const youtube = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{11})/);
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`;
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : null;
}
