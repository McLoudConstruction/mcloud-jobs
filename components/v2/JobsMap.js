'use client';
// The jobs in the current view, on a map. Addresses are looked up when the map
// opens and remembered only until the tab closes.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import 'mapbox-gl/dist/mapbox-gl.css';
import { groupByAddress, pinColor, PIN_COLORS } from '../../lib/jobMap';
import { jobHref } from '../../lib/links';

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
const memory = new Map();
const store = {
  get(key) { if (memory.has(key)) return memory.get(key); try { return JSON.parse(sessionStorage.getItem(`mc-geo ${key}`)); } catch { return null; } },
  set(key, value) { memory.set(key, value); try { sessionStorage.setItem(`mc-geo ${key}`, JSON.stringify(value)); } catch { /* kept in memory */ } },
};

async function locate(place, signal) {
  const known = store.get(place.key);
  if (known) return known;
  const res = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(place.address)}&limit=1&country=us&autocomplete=false&access_token=${TOKEN}`, { signal });
  if (!res.ok) throw new Error('The map service did not answer.');
  const point = (await res.json()).features?.[0]?.geometry?.coordinates || null;
  if (point) store.set(place.key, point);
  return point;
}

// Names and addresses are placed as text, never as HTML.
function popup(place, label) {
  const box = document.createElement('div');
  box.className = 'v2-map-pop';
  for (const row of place.rows) {
    const link = document.createElement('a');
    link.href = jobHref(row.id);
    const name = document.createElement('b');
    name.textContent = row.job.customer_name || 'Unnamed customer';
    const detail = document.createElement('small');
    detail.textContent = [label(row), row.job.job_type].filter(Boolean).join(' · ');
    link.append(name, detail);
    box.append(link);
  }
  const address = document.createElement('small');
  address.textContent = place.address;
  box.append(address);
  return box;
}

export default function JobsMap({ rows, label }) {
  const holder = useRef(null);
  const mapRef = useRef(null);
  const markers = useRef([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [unfound, setUnfound] = useState([]);
  const { places, missing, left } = useMemo(() => groupByAddress(rows), [rows]);
  // Only a change in which jobs are shown redraws the pins.
  const signature = places.map(p => `${p.key}:${p.rows.map(r => `${r.id}${r.view}`).join()}`).join('|');
  const latest = useRef({ places, label });
  latest.current = { places, label };

  useEffect(() => {
    if (!TOKEN) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const mapboxgl = (await import('mapbox-gl')).default;
        if (cancelled || !holder.current) return;
        mapboxgl.accessToken = TOKEN;
        const map = new mapboxgl.Map({ container: holder.current, style: 'mapbox://styles/mapbox/streets-v12', center: [-94.58, 39.05], zoom: 9 });
        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'bottom-right');
        mapRef.current = { map, mapboxgl };
        setReady(true);
      } catch { if (!cancelled) setError('The map could not be opened on this device.'); }
    })();
    return () => { cancelled = true; mapRef.current?.map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    const ctrl = new AbortController();
    const { map, mapboxgl } = mapRef.current;
    markers.current.forEach(m => m.remove());
    markers.current = [];
    setUnfound([]); setError('');
    (async () => {
      const queue = [...latest.current.places];
      const bounds = new mapboxgl.LngLatBounds();
      const lost = [];
      let done = 0;
      const total = queue.length;
      async function worker() {
        for (let place = queue.shift(); place; place = queue.shift()) {
          let point = null;
          try { point = await locate(place, ctrl.signal); } catch (err) { if (!ctrl.signal.aborted) setError(err.message); }
          if (ctrl.signal.aborted) return;
          done += 1;
          setProgress(done < total ? `Finding addresses: ${done} of ${total}` : '');
          if (!point) { lost.push(place); continue; }
          const marker = new mapboxgl.Marker({ color: pinColor(place.rows[0].view) }).setLngLat(point)
            .setPopup(new mapboxgl.Popup({ offset: 30 }).setDOMContent(popup(place, latest.current.label))).addTo(map);
          markers.current.push(marker);
          bounds.extend(point);
        }
      }
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (ctrl.signal.aborted) return;
      setUnfound(lost);
      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 0 });
    })();
    return () => ctrl.abort();
  }, [ready, signature]);

  if (!TOKEN) return <div className="v2-panel v2-empty">The map needs NEXT_PUBLIC_MAPBOX_TOKEN set in Vercel.</div>;
  const unplaced = [...missing, ...unfound.flatMap(p => p.rows)];
  return (
    <>
      {error && <div className="v2-error" role="alert"><span>{error}</span></div>}
      <div className="v2-map" ref={holder} aria-label="Map of jobs" />
      <div className="v2-map-legend">
        {PIN_COLORS.map(c => <span key={c.key}><i style={{ background: c.color }} />{c.label}</span>)}
        {progress && <span role="status">{progress}</span>}
      </div>
      {left > 0 && <div className="v2-note">{left} more {left === 1 ? 'job is' : 'jobs are'} not shown. Pick a view or search to narrow the map.</div>}
      {unplaced.length > 0 && (
        <details className="v2-panel">
          <summary>{unplaced.length} not on the map</summary>
          <ul>{unplaced.map(r => <li key={r.id}><Link className="v2-link" href={jobHref(r.id)}>{r.job.customer_name || 'Unnamed customer'}</Link> {r.job.project_address || 'No address'}</li>)}</ul>
        </details>
      )}
    </>
  );
}
