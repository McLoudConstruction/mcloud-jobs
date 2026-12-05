'use client';
import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useSettings } from '../../lib/useSettings';
import { deriveThemeAccents } from '../../lib/deriveAccent';
import { COMPANY_DEFAULTS } from '../../lib/companyProfile';
import ColorField from '../ColorField';
import { useSection, SettingsCard } from './SettingsCard';

const DETAIL_FIELDS = ['company_legal_name', 'company_dba', 'company_phone', 'company_email', 'company_address', 'company_website', 'timezone'];
const parseDetails = row => ({ ...Object.fromEntries(DETAIL_FIELDS.map(f => [f, row[f] || ''])), timezone: row.timezone || 'America/Chicago' });
function prepareDetails(v) {
  const patch = Object.fromEntries(DETAIL_FIELDS.map(f => [f, v[f].trim() || null]));
  if (!patch.company_legal_name) throw new Error('Enter the legal company name. It is printed on lien waivers.');
  return patch;
}

const ZONES = [
  ['America/New_York', 'Eastern (New York)'],
  ['America/Chicago', 'Central (Chicago)'],
  ['America/Denver', 'Mountain (Denver)'],
  ['America/Phoenix', 'Mountain, no daylight saving (Phoenix)'],
  ['America/Los_Angeles', 'Pacific (Los Angeles)'],
  ['America/Anchorage', 'Alaska (Anchorage)'],
  ['Pacific/Honolulu', 'Hawaii (Honolulu)'],
];

function CompanyDetails() {
  const s = useSection(DETAIL_FIELDS, { parse: parseDetails, prepare: prepareDetails });
  const v = s.values || {};
  const text = (key, label, props) => (
    <div>
      <label htmlFor={key}>{label}</label>
      <input id={key} value={v[key] || ''} onChange={e => s.set(key, e.target.value)} {...props} />
    </div>
  );
  return (
    <SettingsCard title="Company details" intro="Printed on estimates and PDFs, and used in customer emails and the customer portal." section={s}>
      {text('company_legal_name', 'Legal company name (printed on lien waivers)')}
      {text('company_dba', 'DBA (doing business as)', { placeholder: COMPANY_DEFAULTS.brandName })}
      <div className="set-note">The name customers know you by. Printed next to the legal name on estimates, contracts and agreements.</div>
      <div className="two-col">
        {text('company_phone', 'Office phone', { inputMode: 'tel', placeholder: '(816) 555-0100' })}
        {text('company_email', 'Office email', { type: 'email', placeholder: COMPANY_DEFAULTS.email })}
      </div>
      {text('company_address', 'Office address', { placeholder: 'Street, city, state, ZIP' })}
      {text('company_website', 'Website', { placeholder: COMPANY_DEFAULTS.website })}
      <label htmlFor="timezone">Business timezone</label>
      <select id="timezone" value={v.timezone || 'America/Chicago'} onChange={e => s.set('timezone', e.target.value)}>
        {ZONES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </SettingsCard>
  );
}

// Uploads a branding image and points the given app_settings column at it.
function useImageUpload() {
  const { settings, refresh } = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  async function set(field, url, message) {
    const { error: err } = await supabase.from('app_settings').update({ [field]: url }).eq('id', 1);
    if (err) throw err;
    setFlash(message);
    setTimeout(() => setFlash(''), 2500);
    await refresh();
  }
  async function upload(e, field, prefix) {
    const file = e.target.files[0];
    if (!file) return;
    setError(''); setBusy(true);
    try {
      const path = `${prefix}-${Date.now()}.${file.name.split('.').pop()}`;
      const { error: uploadError } = await supabase.storage.from('branding').upload(path, file, { upsert: true });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('branding').getPublicUrl(path);
      await set(field, data.publicUrl, 'Uploaded');
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }
  async function clear(field) {
    setError('');
    try { await set(field, null, 'Removed'); } catch (err) { setError(err.message); }
  }
  return { settings, busy, error, flash, upload, clear };
}

const DEFAULT_BRAND = '#9b773d';
const BRAND_FIELDS = ['brand_color'];

function LogoAndBrand() {
  const image = useImageUpload();
  const s = useSection(BRAND_FIELDS);
  const v = s.values || {};
  return (
    <SettingsCard
      title="Logo and brand"
      section={s}
      actions={<button type="button" className="btn btn-sm" onClick={() => s.set('brand_color', DEFAULT_BRAND)}>Reset color</button>}
    >
      {image.settings.logo_url && <img className="set-image" src={image.settings.logo_url} alt="Current logo" />}
      <label htmlFor="logoUpload">Upload a new logo (PNG or SVG, transparent background works best)</label>
      <input id="logoUpload" type="file" accept="image/png,image/svg+xml,image/jpeg" onChange={e => image.upload(e, 'logo_url', 'logo')} disabled={image.busy} />
      <div className="set-note">Used on estimates, contracts, invoices, change orders, work orders, updates and the subcontractor application page. It saves as soon as you pick a file.</div>
      {(image.busy || image.flash) && <div className="set-note" role="status">{image.busy ? 'Uploading…' : image.flash}</div>}
      {image.error && <div className="error-text" role="alert">{image.error}</div>}
      <div style={{ marginTop: 16 }}>
        <ColorField label="Brand color" id="brandColor" value={v.brand_color} fallback={DEFAULT_BRAND} onChange={c => s.set('brand_color', c)} />
        <BrandColorPreview hex={v.brand_color || DEFAULT_BRAND} />
        <div className="set-note">Used in the emails the app sends and on pages outside the staff app. The staff app keeps its own colors.</div>
      </div>
    </SettingsCard>
  );
}

const PHOTO_FIELDS = ['photo_file_prefix'];
const preparePhotos = v => ({ photo_file_prefix: (v.photo_file_prefix || '').trim() || null });

function Photos() {
  const image = useImageUpload();
  const s = useSection(PHOTO_FIELDS, { prepare: preparePhotos });
  const v = s.values || {};
  const example = (v.photo_file_prefix || '').trim().replace(/[^A-Za-z0-9]+/g, '-') || 'YourCompany';
  return (
    <SettingsCard title="Photos" section={s}>
      <label htmlFor="watermarkUpload">Watermark stamped on every photo you upload (PNG with a transparent background)</label>
      {image.settings.watermark_logo_url && <img className="set-image" src={image.settings.watermark_logo_url} alt="Current watermark logo" />}
      <input id="watermarkUpload" type="file" accept="image/png,image/svg+xml,image/jpeg" onChange={e => image.upload(e, 'watermark_logo_url', 'watermark')} disabled={image.busy} />
      <div className="set-note">Leave this empty to use the main logo.</div>
      {image.settings.watermark_logo_url && <button type="button" className="btn btn-sm" onClick={() => image.clear('watermark_logo_url')}>Use main logo instead</button>}
      {(image.busy || image.flash) && <div className="set-note" role="status">{image.busy ? 'Uploading…' : image.flash}</div>}
      {image.error && <div className="error-text" role="alert">{image.error}</div>}
      <label htmlFor="photoFilePrefix" style={{ marginTop: 16 }}>File name prefix</label>
      <input id="photoFilePrefix" value={v.photo_file_prefix || ''} onChange={e => s.set('photo_file_prefix', e.target.value)} maxLength={30} placeholder="Company name" />
      <div className="set-note">Downloads look like {example}-MC26012-2026-10-27-091422.jpg. This text is also stamped on photos when there is no logo.</div>
    </SettingsCard>
  );
}

function BrandColorPreview({ hex }) {
  const derived = deriveThemeAccents(hex);
  if (!derived) return null;
  return (
    <div style={{ display: 'flex', gap: 20, marginTop: 14 }}>
      <div>
        <div style={{ fontSize: 10.5, color: 'var(--ink-soft)', marginBottom: 6 }}>On light mode</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <div style={{ width: 60, height: 34, borderRadius: 5, background: derived.accentLight, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 11, fontWeight: 700 }}>Save</div>
          <div style={{ width: 60, height: 34, borderRadius: 5, background: derived.accentLightHover, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 700 }}>hover</div>
        </div>
      </div>
      <div style={{ background: '#1a1a1d', padding: '8px 10px', borderRadius: 6 }}>
        <div style={{ fontSize: 10.5, color: '#9a968f', marginBottom: 6 }}>On dark mode</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <div style={{ width: 60, height: 34, borderRadius: 5, background: derived.accentDark, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 11, fontWeight: 700 }}>Save</div>
          <div style={{ width: 60, height: 34, borderRadius: 5, background: derived.accentDarkHover, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 700 }}>hover</div>
        </div>
      </div>
    </div>
  );
}

export default function CompanySettings() {
  return (<><CompanyDetails /><LogoAndBrand /><Photos /></>);
}
