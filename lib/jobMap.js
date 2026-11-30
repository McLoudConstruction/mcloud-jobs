// What the jobs map shows. Pure functions.
export const MAP_LIMIT = 150;

export const PIN_COLORS = [
  { key: 'estimating', label: 'Estimating', color: '#9B773D', views: ['walkthroughs', 'estimating', 'waiting'] },
  { key: 'work', label: 'Approved or in progress', color: '#2f6b3f', views: ['approved', 'progress', 'closing'] },
  { key: 'hold', label: 'On hold', color: '#c98a00', views: ['hold'] },
  { key: 'other', label: 'Other', color: '#6b6350', views: [] },
];

export const pinColor = view => (PIN_COLORS.find(c => c.views.includes(view)) || PIN_COLORS[PIN_COLORS.length - 1]).color;

export function jobAddress(job) {
  const full = String(job.project_address || '').trim();
  if (full) return full;
  return [job.project_street, job.project_city, job.project_state, job.project_zip].map(v => String(v || '').trim()).filter(Boolean).join(', ');
}

// Jobs at one address share a pin.
export function groupByAddress(rows, limit = MAP_LIMIT) {
  const places = new Map();
  const missing = [];
  let left = 0;
  for (const row of rows) {
    const address = jobAddress(row.job);
    if (!address) { missing.push(row); continue; }
    const key = address.toLowerCase().replace(/\s+/g, ' ');
    if (!places.has(key)) {
      if (places.size >= limit) { left += 1; continue; }
      places.set(key, { key, address, rows: [] });
    }
    places.get(key).rows.push(row);
  }
  return { places: [...places.values()], missing, left };
}
