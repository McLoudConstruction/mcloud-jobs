'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { allCategories, templateName } from '../lib/assemblies';
import { freshLines } from '../lib/scopeItems';
import { appHref } from '../lib/links';

// Adds a saved set of scope lines to the scope being edited. It only adds
// lines; nothing is saved until "Save scope" is pressed. To prefill the whole
// estimate (terms, timeline, Choices), use "Apply a job type kit".
export default function AssemblyPicker({ onApply, align = 'left' }) {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState(null);

  useEffect(() => {
    if (!open || templates) return;
    (async () => {
      const [{ data: t }, { data: i }] = await Promise.all([
        supabase.from('assembly_templates').select('*').eq('active', true).order('sort_order'),
        supabase.from('assembly_template_items').select('*').order('sort_order'),
      ]);
      const rows = i || [];
      setTemplates((t || []).map(x => ({ ...x, items: rows.filter(r => r.template_id === x.id) })).filter(x => x.items.some(r => r.text?.trim())));
    })();
  }, [open, templates]);

  function pick(t) {
    onApply(freshLines(t.items));
    setOpen(false);
  }

  return (
    <div style={{ display: 'inline-block', position: 'relative', marginRight: align === 'right' ? 0 : 8 }}>
      <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(o => !o)}>+ From assembly</button>
      {open && (
        <div style={{ position: 'absolute', zIndex: 5, top: 'calc(100% + 4px)', [align === 'right' ? 'right' : 'left']: 0, textAlign: 'left', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 10, minWidth: 260, maxHeight: 340, overflowY: 'auto', boxShadow: '0 2px 10px rgba(0,0,0,0.12)' }}>
          {allCategories(templates).map(cat => {
            const list = (templates || []).filter(t => t.category === cat.key);
            if (!list.length) return null;
            return (
              <div key={cat.key} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#9b773d' }}>{cat.label}</div>
                {list.map(t => (
                  <button key={t.id} type="button" className="btn btn-sm" style={{ display: 'block', width: '100%', textAlign: 'left', marginTop: 4 }} onClick={() => pick(t)}>
                    {templateName(t)}
                  </button>
                ))}
              </div>
            );
          })}
          {templates === null && <div style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>Loading…</div>}
          {templates && !templates.length && <div style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>No assemblies set up yet.</div>}
          <Link href={appHref('assemblies')} style={{ fontSize: 11 }} onClick={() => setOpen(false)}>Manage assemblies →</Link>
        </div>
      )}
    </div>
  );
}
