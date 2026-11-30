'use client';
// Search everything and jump to it. Opens with Ctrl K or Command K.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { allRows } from '../../lib/estimateBuilderData';
import { searchCommands } from '../../lib/commands';
import { canAccessPath } from '../../lib/permissions';
import { SearchIcon } from './icons';

export default function CommandBar({ open, initial = '', role, onClose }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [data, setData] = useState({ jobs: [], people: [], items: [] });
  const [at, setAt] = useState(0);
  const input = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initial);
    setAt(0);
    setTimeout(() => input.current?.focus(), 30);
    let live = true;
    const safe = promise => promise.catch(() => []);
    Promise.all([
      safe(allRows(() => supabase.from('jobs').select('id, customer_name, project_number, project_address, property_name, job_type').order('created_at', { ascending: false }).order('id'))),
      safe(allRows(() => supabase.from('contacts').select('id, name, first_name, last_name, contact_email, contact_phone').order('name').order('id'))),
      safe(allRows(() => supabase.from('price_book_items').select('id, name, trade, unit, unit_cost').eq('active', true).order('name_key').order('id'))),
    ]).then(([jobs, people, items]) => { if (live) setData({ jobs, people, items }); });
    return () => { live = false; };
  }, [open, initial]);

  const groups = useMemo(() => searchCommands(query, { ...data, canOpen: path => canAccessPath(role, path) }), [query, data, role]);
  const flat = groups.flatMap(g => g.results);

  if (!open) return null;

  function go(result) {
    if (!result) return;
    onClose();
    router.push(result.href);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAt(i => Math.min(i + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(flat[at]); }
  }

  let index = -1;
  return (
    <div className="v2-cmd-overlay" onMouseDown={onClose}>
      <div className="v2-cmd" role="dialog" aria-modal="true" aria-label="Search" onMouseDown={e => e.stopPropagation()}>
        <div className="v2-cmd-head">
          <SearchIcon />
          <input ref={input} value={query} onChange={e => { setQuery(e.target.value); setAt(0); }} onKeyDown={onKeyDown}
            placeholder="Search jobs, people, items, or type: estimate Jane" aria-label="Search or type a command" />
          <button type="button" className="v2-link" onClick={onClose}>Close</button>
        </div>
        <div className="v2-cmd-results" role="listbox">
          {groups.map(group => (
            <div key={group.title}>
              <div className="v2-kicker v2-cmd-group">{group.title}</div>
              {group.results.map(r => {
                index += 1;
                const i = index;
                return (
                  <button key={r.key} type="button" role="option" aria-selected={i === at} className={`v2-cmd-row ${i === at ? 'active' : ''}`}
                    onMouseEnter={() => setAt(i)} onClick={() => go(r)}>
                    <span>{r.label}</span>
                    {r.sub && <small>{r.sub}</small>}
                  </button>
                );
              })}
            </div>
          ))}
          {!flat.length && <div className="v2-empty">Nothing matches &ldquo;{query}&rdquo;.</div>}
        </div>
      </div>
    </div>
  );
}
