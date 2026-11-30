'use client';
// Settings, Client documents: the company details and defaults that every
// estimate, PDF and customer email uses. Set once.
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSettings } from '../lib/useSettings';
import PaymentTermsEditor from './PaymentTermsEditor';
import { normalizeTerms, FALLBACK_TERMS, DEFAULT_VALID_DAYS } from '../lib/paymentTerms';
import { warrantyText, COMPANY_DEFAULTS } from '../lib/companyProfile';
import { askConfirm } from '../lib/dialogs';

const FIELDS = ['company_phone', 'company_email', 'company_address', 'company_website', 'welcome_video_url', 'estimate_warranty_text'];

export default function ClientDocumentsCard() {
  const { refresh } = useSettings();
  const [form, setForm] = useState(null);
  const [warrantyMonths, setWarrantyMonths] = useState(12);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('app_settings').select('*').eq('id', 1).single().then(({ data, error: err }) => {
      if (err) { setError(err.message); return; }
      if (!('company_phone' in data)) { setError('Run migration 183 in the Supabase SQL editor to use these settings.'); return; }
      setWarrantyMonths(data.warranty_default_months || 12);
      setForm({
        ...Object.fromEntries(FIELDS.map(f => [f, data[f] || ''])),
        default_estimate_valid_days: data.default_estimate_valid_days ?? DEFAULT_VALID_DAYS,
        residential: normalizeTerms(data.default_payment_terms_residential) || { ...FALLBACK_TERMS.residential },
        commercial: normalizeTerms(data.default_payment_terms_commercial) || { ...FALLBACK_TERMS.commercial },
      });
    });
  }, []);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));

  async function save() {
    setError(''); setMsg('');
    const video = form.welcome_video_url.trim();
    if (video && !/^https:\/\//i.test(video)) { setError('The welcome video link must start with https://'); return; }
    setSaving(true);
    const { error: err } = await supabase.from('app_settings').update({
      ...Object.fromEntries(FIELDS.map(f => [f, form[f].trim() || null])),
      default_estimate_valid_days: Number(form.default_estimate_valid_days) || DEFAULT_VALID_DAYS,
      default_payment_terms_residential: normalizeTerms(form.residential),
      default_payment_terms_commercial: normalizeTerms(form.commercial),
    }).eq('id', 1);
    setSaving(false);
    if (err) { setError(err.message); return; }
    await refresh();
    setMsg('Saved.');
    setTimeout(() => setMsg(''), 3000);
  }

  if (!form) return <div className="card"><h3>Client documents</h3>{error ? <div className="error-text">{error}</div> : <div className="empty-state">Loading…</div>}</div>;

  const text = (key, label, props) => (
    <div className="form-group">
      <label>{label}</label>
      <input value={form[key]} onChange={e => set(key, e.target.value)} {...props} />
    </div>
  );

  return (
    <>
      <div className="card">
        <h3>Office contact</h3>
        <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 10 }}>Printed on estimates and PDFs, and used in customer emails and the customer portal.</div>
        {text('company_phone', 'Office phone', { inputMode: 'tel', placeholder: '(816) 555-0100' })}
        {text('company_email', 'Office email', { type: 'email', placeholder: COMPANY_DEFAULTS.email })}
        {text('company_address', 'Office address', { placeholder: 'Street, city, state, ZIP' })}
        {text('company_website', 'Website', { placeholder: COMPANY_DEFAULTS.website })}
      </div>

      <div className="card">
        <h3>Estimate defaults</h3>
        <div className="form-group">
          <label>Estimates stay valid for (days)</label>
          <input inputMode="numeric" value={form.default_estimate_valid_days} onChange={e => set('default_estimate_valid_days', e.target.value.replace(/\D/g, ''))} style={{ maxWidth: 120 }} />
        </div>
        {text('welcome_video_url', 'Welcome video link (optional)', { placeholder: 'https://…' })}
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Warranty wording on estimates</label>
          <textarea rows={3} value={form.estimate_warranty_text} onChange={e => set('estimate_warranty_text', e.target.value)} placeholder={warrantyText(warrantyMonths)} />
          <div style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>Leave blank to use the sentence shown, which follows your warranty length under Automation.</div>
        </div>
      </div>

      <div className="card">
        <h3>Default payment terms: residential</h3>
        <PaymentTermsEditor value={form.residential} onChange={v => set('residential', v)} total={0} />
      </div>
      <div className="card">
        <h3>Default payment terms: commercial</h3>
        <PaymentTermsEditor value={form.commercial} onChange={v => set('commercial', v)} total={0} />
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save client document settings'}</button>
        {msg && <span className="saved-flash">{msg}</span>}
        {error && <span className="error-text">{error}</span>}
      </div>

      <SnippetsCard />
    </>
  );
}

function SnippetsCard() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const load = () => supabase.from('estimate_snippets').select('*').order('sort_order').order('created_at').then(({ data, error: err }) => {
    if (err) { setError('Run migration 186 in the Supabase SQL editor to use saved sentences.'); setRows([]); return; }
    setRows(data || []);
  });
  useEffect(() => { load(); }, []);

  async function run(query) {
    setError('');
    const { error: err } = await query;
    if (err) setError(err.message); else load();
  }

  return (
    <div className="card">
      <h3>Saved sentences</h3>
      <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 10 }}>
        Reusable recommendation wording. These fill in on their own: {'{client_first_name}'}, {'{project_title}'}, {'{address}'}.
      </div>
      {(rows || []).map(r => (
        <div key={r.id} className="list-row" style={{ flexWrap: 'wrap' }}>
          <input defaultValue={r.title} aria-label="Name" style={{ width: 180, flex: 'none' }} onBlur={e => { if (e.target.value.trim() && e.target.value !== r.title) run(supabase.from('estimate_snippets').update({ title: e.target.value.trim(), updated_at: new Date().toISOString() }).eq('id', r.id)); }} />
          <textarea defaultValue={r.body} aria-label="Sentence" onBlur={e => { if (e.target.value.trim() && e.target.value !== r.body) run(supabase.from('estimate_snippets').update({ body: e.target.value.trim(), updated_at: new Date().toISOString() }).eq('id', r.id)); }} />
          <button type="button" className="row-remove" aria-label="Delete sentence" onClick={async () => { if ((await askConfirm(`Delete "${r.title}"?`))) run(supabase.from('estimate_snippets').delete().eq('id', r.id)); }}>×</button>
        </div>
      ))}
      {error && <div className="error-text">{error}</div>}
      <button type="button" className="btn btn-sm" onClick={() => run(supabase.from('estimate_snippets').insert({ title: 'New sentence', body: '{client_first_name}, we recommend this Choice because ', sort_order: rows?.length || 0 }))}>+ Add sentence</button>
    </div>
  );
}
