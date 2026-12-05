'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { askConfirm } from '../../lib/dialogs';
import { parseAmount } from '../../lib/priceBook';
import { normalizeTerms, FALLBACK_TERMS, DEFAULT_VALID_DAYS } from '../../lib/paymentTerms';
import PaymentTermsEditor from '../PaymentTermsEditor';
import GcRates from '../GcRates';
import { useSection, SettingsCard } from './SettingsCard';

const PRICING_FIELDS = ['default_margin_percent', 'default_material_tax_percent'];
const parsePricing = row => ({ margin: String(Number(row.default_margin_percent ?? 25)), tax: row.default_material_tax_percent === null || row.default_material_tax_percent === undefined ? '' : String(Number(row.default_material_tax_percent)) });
function preparePricing(v) {
  const margin = parseAmount(v.margin);
  const tax = parseAmount(v.tax);
  if (margin === null || !(margin >= 0 && margin < 100)) throw new Error('Margin must be 0 to under 100.');
  if (tax !== null && !(tax >= 0 && tax < 100)) throw new Error('Tax must be 0 to under 100.');
  return { default_margin_percent: margin, default_material_tax_percent: tax };
}

function PricingSettings() {
  const s = useSection(PRICING_FIELDS, { parse: parsePricing, prepare: preparePricing });
  const v = s.values || {};
  return (
    <SettingsCard title="Pricing" intro="Used by the price book and new estimates. Estimates already written are not repriced." section={s}>
      <div className="two-col">
        <div>
          <label htmlFor="defaultMargin">Default margin (%)</label>
          <input id="defaultMargin" inputMode="decimal" value={v.margin ?? ''} onChange={e => s.set('margin', e.target.value)} />
        </div>
        <div>
          <label htmlFor="materialTax">Sales tax on materials (%)</label>
          <input id="materialTax" inputMode="decimal" value={v.tax ?? ''} onChange={e => s.set('tax', e.target.value)} />
        </div>
      </div>
    </SettingsCard>
  );
}

const GC_FIELDS = ['gc_percent', 'gc_minimum'];
function prepareGc(v) {
  const percent = parseAmount(v.gc_percent);
  const minimum = parseAmount(v.gc_minimum);
  if (percent === null || !(percent >= 0 && percent < 100)) throw new Error('Enter the percent as a number under 100.');
  if (minimum === null || !(minimum >= 0)) throw new Error('Enter the minimum in dollars, or 0.');
  return { gc_percent: percent, gc_minimum: minimum };
}

function GeneralConditionsSettings() {
  const s = useSection(GC_FIELDS, { prepare: prepareGc });
  const v = s.values || {};
  return (
    <SettingsCard title="General conditions" intro="Each new estimate starts with these. Both can be changed on the estimate." section={s} after={<GcRates />}>
      <div className="two-col">
        <div>
          <label htmlFor="gcPercent">Percent of picked work</label>
          <input id="gcPercent" inputMode="decimal" value={v.gc_percent ?? ''} onChange={e => s.set('gc_percent', e.target.value.replace(/[^\d.]/g, ''))} />
        </div>
        <div>
          <label htmlFor="gcMinimum">Minimum for the percentage ($)</label>
          <input id="gcMinimum" inputMode="decimal" value={v.gc_minimum ?? ''} onChange={e => s.set('gc_minimum', e.target.value.replace(/[^\d.]/g, ''))} />
        </div>
      </div>
    </SettingsCard>
  );
}

const DEFAULT_FIELDS = ['default_estimate_valid_days', 'welcome_video_url'];
const parseDefaults = row => ({ default_estimate_valid_days: row.default_estimate_valid_days ?? DEFAULT_VALID_DAYS, welcome_video_url: row.welcome_video_url || '' });
function prepareDefaults(v) {
  const video = v.welcome_video_url.trim();
  if (video && !/^https:\/\//i.test(video)) throw new Error('The welcome video link must start with https://');
  return { default_estimate_valid_days: Number(v.default_estimate_valid_days) || DEFAULT_VALID_DAYS, welcome_video_url: video || null };
}

function EstimateDefaults() {
  const s = useSection(DEFAULT_FIELDS, { parse: parseDefaults, prepare: prepareDefaults });
  const v = s.values || {};
  return (
    <SettingsCard title="Estimate defaults" section={s}>
      <label htmlFor="validDays">Estimates stay valid for (days)</label>
      <input id="validDays" inputMode="numeric" style={{ maxWidth: 160 }} value={v.default_estimate_valid_days ?? ''} onChange={e => s.set('default_estimate_valid_days', e.target.value.replace(/\D/g, ''))} />
      <label htmlFor="welcomeVideo">Welcome video link (optional)</label>
      <input id="welcomeVideo" value={v.welcome_video_url || ''} placeholder="https://…" onChange={e => s.set('welcome_video_url', e.target.value)} />
    </SettingsCard>
  );
}

const TERM_FIELDS = ['default_payment_terms_residential', 'default_payment_terms_commercial'];
const parseTerms = row => ({
  residential: normalizeTerms(row.default_payment_terms_residential) || { ...FALLBACK_TERMS.residential },
  commercial: normalizeTerms(row.default_payment_terms_commercial) || { ...FALLBACK_TERMS.commercial },
});
const prepareTerms = v => ({ default_payment_terms_residential: normalizeTerms(v.residential), default_payment_terms_commercial: normalizeTerms(v.commercial) });

function PaymentTermsSettings() {
  const s = useSection(TERM_FIELDS, { parse: parseTerms, prepare: prepareTerms });
  const [kind, setKind] = useState('residential');
  const v = s.values || {};
  return (
    <SettingsCard title="Payment terms" intro="What new estimates start with. Save keeps both residential and commercial." section={s}>
      <div className="set-seg" role="group" aria-label="Job type">
        {['residential', 'commercial'].map(k => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'residential' ? 'Residential' : 'Commercial'}</button>
        ))}
      </div>
      {v[kind] && <PaymentTermsEditor key={kind} value={v[kind]} onChange={t => s.set(kind, t)} total={0} />}
    </SettingsCard>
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

const CONTRACT_MIN_FIELDS = ['contract_min_residential', 'contract_min_commercial', 'contract_min_basis'];

function ContractMinimumSettings() {
  const s = useSection(CONTRACT_MIN_FIELDS);
  const v = s.values || {};
  const field = (key, label) => (
    <div>
      <label>{label}</label>
      <input
        inputMode="decimal"
        value={v[key] ?? ''}
        placeholder="No minimum"
        onChange={e => {
          const raw = e.target.value.replace(/[$,\s]/g, '');
          s.set(key, raw === '' ? null : (Number.isNaN(Number(raw)) ? v[key] : Number(raw)));
        }}
      />
    </div>
  );
  return (
    <SettingsCard
      title="Contract minimums"
      intro="The smallest contract price you'll take on, set separately for residential and commercial. A job under its minimum is flagged and can't be moved to Approved until an owner overrides it from the job. Leave blank for no minimum."
      section={s}
    >
      <div className="two-col">
        {field('contract_min_residential', 'Residential minimum ($)')}
        {field('contract_min_commercial', 'Commercial minimum ($)')}
      </div>

      <label style={{ marginTop: 12 }}>Measure the minimum against</label>
      {[
        ['base', 'Contract price only'],
        ['contract_value', 'Contract value (contract price + accepted change orders)'],
      ].map(([key, text]) => (
        <label key={key} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontWeight: 400, cursor: 'pointer', marginBottom: 4 }}>
          <input type="radio" name="contract_min_basis" style={{ width: 'auto', marginTop: 3 }} checked={(v.contract_min_basis || 'base') === key} onChange={() => s.set('contract_min_basis', key)} />
          <span>{text}</span>
        </label>
      ))}
    </SettingsCard>
  );
}

const SIGN_FIELDS = ['feature_sign_once'];

function SignOnceSettings() {
  const s = useSection(SIGN_FIELDS);
  const v = s.values || {};
  return (
    <SettingsCard
      title="Signing"
      intro="The client reads the contract, with the Notice to Owner in it, and signs once. That approves the estimate and signs the contract. From the estimate link they confirm their email with a code first. The portal invite goes out at 8 a.m. the day after signing, and the deposit invoice is drafted for you to send. Estimate links last 90 days."
      section={s}
    >
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, cursor: 'pointer' }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={!!v.feature_sign_once} onChange={e => s.set('feature_sign_once', e.target.checked)} />
        Sign the contract once, from the estimate
      </label>
    </SettingsCard>
  );
}

export default function EstimateSettings() {
  return (
    <>
      <PricingSettings />
      <GeneralConditionsSettings />
      <EstimateDefaults />
      <PaymentTermsSettings />
      <SnippetsCard />
      <ContractMinimumSettings />
      <SignOnceSettings />
    </>
  );
}
