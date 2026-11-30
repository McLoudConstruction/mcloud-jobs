'use client';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { useRequireAuth } from '../../../lib/useAuth';
import AppShell from '../../../components/AppShell';
import Breadcrumb from '../../../components/Breadcrumb';
import KitEditor from '../../../components/KitEditor';
import { ASSEMBLY_TIERS, allCategories, templateName } from '../../../lib/assemblies';
import { categoryLabel } from '../../../lib/kits';
import { appHref } from '../../../lib/links';
import { askText } from '../../../lib/dialogs';

// Job type kits. A kit can prefill an estimate's scope, terms, timeline,
// payment terms, Choices, Options and general conditions. Applying one happens
// on the job's Scope page; this page owns the library.
const TIERED = ['kitchen', 'bath'];

export default function AssemblyTemplatesPage() {
  const { session, loading } = useRequireAuth();
  const [templates, setTemplates] = useState([]);
  const [items, setItems] = useState({}); // template_id -> items[]
  const [category, setCategory] = useState('kitchen');
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data: t, error: err } = await supabase.from('assembly_templates').select('*').order('sort_order').order('created_at');
    if (err) { setError(`${err.message}. Make sure migrations 141 and 185 have been run.`); return; }
    setTemplates(t || []);
    const { data: i } = await supabase.from('assembly_template_items').select('*').order('sort_order');
    const byTemplate = {};
    for (const row of i || []) (byTemplate[row.template_id] = byTemplate[row.template_id] || []).push(row);
    setItems(byTemplate);
  }, []);

  useEffect(() => { if (session) load(); }, [session, load]);

  async function create(row) {
    setError('');
    const { data, error: err } = await supabase.from('assembly_templates').insert(row).select().single();
    if (err) { setError(/tier/.test(err.message) ? 'Run migration 185 in the Supabase SQL editor first.' : err.message); return; }
    await load();
    setOpenId(data.id);
  }

  async function newKit() {
    const label = (await askText('Name the new kit:'));
    if (label?.trim()) create({ category, tier: null, label: label.trim() });
  }

  if (loading || !session) return null;

  const list = templates.filter(t => t.category === category)
    .sort((a, b) => ASSEMBLY_TIERS.findIndex(x => x.key === a.tier) - ASSEMBLY_TIERS.findIndex(x => x.key === b.tier));
  const missingTiers = TIERED.includes(category) ? ASSEMBLY_TIERS.filter(t => !list.some(x => x.tier === t.key)) : [];

  return (
    <AppShell>
      <div className="container container-wide">
        <Breadcrumb href={appHref('estimating')} label="Estimating" />
        <div className="top-actions">
          <h2 style={{ margin: 0, color: 'var(--heading)' }}>Assemblies and job type kits</h2>
        </div>
        <div style={{ fontSize: 12, color: 'var(--ink-soft)', margin: '4px 0 14px', maxWidth: 640 }}>
          Apply a kit from a job&apos;s Scope page, then tailor it to that project. Price bands here are rough notes for you and never reach a customer.
        </div>
        {error && <div className="error-text" style={{ marginBottom: 10 }}>{error}</div>}

        <div className="tab-sections-pills" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          {allCategories(templates).map(c => (
            <button key={c.key} type="button" className={`tab-section-btn${category === c.key ? ' active' : ''}`} onClick={() => setCategory(c.key)}>{c.label}</button>
          ))}
        </div>

        {list.map(t => {
          const rows = items[t.id] || [];
          const isOpen = openId === t.id;
          const extras = [t.choice_pack?.length && `${t.choice_pack.length} Choices`, t.option_pack?.length && `${t.option_pack.length} Options`, rows.length && `${rows.length} line${rows.length === 1 ? '' : 's'}`].filter(Boolean).join(', ');
          return (
            <div key={t.id} className="card" style={{ marginBottom: 12 }}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : t.id)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, width: '100%', background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                <h3 style={{ margin: 0 }}>{templateName(t)}{extras ? ` (${extras})` : ''}{t.active ? '' : ' (off)'}</h3>
                <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{isOpen ? 'Hide' : 'Edit'}</span>
              </button>
              {isOpen && <KitEditor kit={t} rows={rows} onChanged={load} onError={setError} />}
            </div>
          );
        })}
        {!list.length && !missingTiers.length && <div className="empty-state">No {categoryLabel(category).toLowerCase()} kits yet.</div>}

        <div className="section-actions">
          <button type="button" className="btn btn-sm btn-primary" onClick={newKit}>+ New kit</button>
          {missingTiers.map(t => (
            <button key={t.key} type="button" className="btn btn-sm" onClick={() => create({ category, tier: t.key, label: `${categoryLabel(category)}: ${t.label}` })}>Set up {t.label} set</button>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
