'use client';
// Records opens, time on each Choice and items tapped. Never blocks the page
// and never runs for staff.
import { useCallback, useEffect, useRef } from 'react';

const FLUSH_MS = 30000;

// watch: changes when the rows on screen are replaced (the view was switched).
export default function useEngagement({ ready, send, watch = '' }) {
  const sender = useRef(send);
  sender.current = send;
  const session = useRef('');
  if (!session.current) session.current = Math.random().toString(36).slice(2, 12);
  const clicked = useRef(new Set());

  const record = useCallback(events => {
    if (!sender.current || !events.length) return;
    Promise.resolve(sender.current(events.map(e => ({ session_key: session.current, ...e })))).catch(() => {});
  }, []);

  useEffect(() => {
    if (ready && sender.current) record([{ event: 'open' }]);
  }, [ready, record]);

  useEffect(() => {
    if (!ready || !sender.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const showing = new Map(); // element -> time it came into view
    const totals = new Map(); // choice id -> { label, ms }
    const bank = (el, now) => {
      const since = showing.get(el);
      if (since === undefined) return;
      const row = totals.get(el.dataset.choiceId) || { label: el.dataset.choiceLabel, ms: 0 };
      row.ms += now - since;
      totals.set(el.dataset.choiceId, row);
    };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const now = Date.now();
        // Half the card, or the card filling half the screen.
        const visible = entry.intersectionRatio >= 0.5 || entry.intersectionRect.height >= window.innerHeight / 2;
        if (visible && !showing.has(entry.target)) showing.set(entry.target, now);
        if (!visible) { bank(entry.target, now); showing.delete(entry.target); }
      }
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    document.querySelectorAll('[data-choice-id]').forEach(el => observer.observe(el));
    const flush = () => {
      const now = Date.now();
      for (const el of showing.keys()) { bank(el, now); showing.set(el, now); }
      const events = [];
      for (const [id, row] of totals) {
        const seconds = Math.round(row.ms / 1000);
        if (seconds >= 2) { events.push({ event: 'choice_time', item_kind: 'choice', item_id: id, item_label: row.label, seconds }); totals.delete(id); }
      }
      record(events);
    };
    // Time in a hidden tab does not count.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { flush(); showing.clear(); }
      else document.querySelectorAll('[data-choice-id]').forEach(el => { observer.unobserve(el); observer.observe(el); });
    };
    const timer = setInterval(() => { if (document.visibilityState === 'visible') flush(); }, FLUSH_MS);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      clearInterval(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, [ready, record, watch]);

  const onOpen = useCallback(item => {
    const id = item?.id || item?.text;
    if (!id || clicked.current.has(id)) return;
    clicked.current.add(id);
    record([{ event: 'item_click', item_kind: item.kind || 'line', item_id: String(id), item_label: item.text }]);
  }, [record]);

  const onDownload = useCallback(() => record([{ event: 'download' }]), [record]);

  return { onOpen, onDownload };
}
