// What a customer looked at, summed up for staff, and the checks on what a
// link visitor's browser may record.
const EVENTS = ['open', 'choice_time', 'item_click', 'download'];
const clip = (v, n) => (v === null || v === undefined || v === '' ? null : String(v).slice(0, n));

export function cleanEvents(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 20).filter(e => EVENTS.includes(e?.event)).map(e => ({
    event: e.event,
    session_key: clip(e.session_key, 60) || 'unknown',
    item_kind: clip(e.item_kind, 20),
    item_id: clip(e.item_id, 80),
    item_label: clip(e.item_label, 200),
    seconds: Number.isFinite(Number(e.seconds)) && e.seconds !== null ? Math.min(3600, Math.max(0, Math.round(Number(e.seconds)))) : null,
  }));
}

export const VIEWER_LABELS = { customer: 'Customer', family: 'Family link', link: 'Estimate link' };

export function summarizeEngagement(rows) {
  const list = rows || [];
  const opens = list.filter(r => r.event === 'open');
  const times = new Map();
  const clicks = new Map();
  for (const r of list) {
    const key = r.item_id || r.item_label;
    if (!key) continue;
    if (r.event === 'choice_time') {
      const row = times.get(key) || { label: r.item_label || 'Choice', seconds: 0 };
      row.seconds += r.seconds || 0;
      times.set(key, row);
    }
    if (r.event === 'item_click') {
      const row = clicks.get(key) || { label: r.item_label || 'Item', count: 0 };
      row.count += 1;
      clicks.set(key, row);
    }
  }
  const viewers = {};
  for (const r of opens) viewers[r.viewer] = (viewers[r.viewer] || 0) + 1;
  const last = opens.reduce((a, r) => (!a || r.created_at > a ? r.created_at : a), null);
  return {
    opens: opens.length,
    lastOpened: last,
    viewers,
    downloads: list.filter(r => r.event === 'download').length,
    choices: [...times.values()].sort((a, b) => b.seconds - a.seconds),
    clicks: [...clicks.values()].sort((a, b) => b.count - a.count),
  };
}

export function secondsLabel(seconds) {
  if (seconds < 60) return `${seconds} sec`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m} min ${s} sec` : `${m} min`;
}
