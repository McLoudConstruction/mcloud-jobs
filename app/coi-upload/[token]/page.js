'use client';
// Where a subcontractor's insurance agent sends certificates. No sign in.
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Chrome from '../../../components/SubcontractorApplyChrome';
import { supabase } from '../../../lib/supabaseClient';
import { docTypeLabel, checkComplianceFile, COMPLIANCE_FILE_ACCEPT } from '../../../lib/compliance';

const STATE = { missing: 'Needed', rejected: 'Needs a corrected copy', expired: 'Expired', insufficient: 'Coverage too low', pending: 'Received, in review', ok: 'On file', expiring: 'Expiring soon' };
const EMPTY = { file: null, expiresAt: '', carrier: '', policy: '' };

function Certificate({ token, item, onDone }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const id = k => `${item.doc_type}-${k}`;

  async function send(e) {
    e.preventDefault();
    const check = checkComplianceFile(form.file);
    if (!check.ok) { setError(check.error); return; }
    if (!form.expiresAt) { setError('Enter the expiration date.'); return; }
    setBusy(true);
    setError('');
    const post = async body => {
      const res = await fetch('/api/public/coi-upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, docType: item.doc_type, fileName: form.file.name, ...body }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      return data;
    };
    try {
      const signed = await post({ action: 'sign', size: form.file.size, contentType: form.file.type });
      const { error: upErr } = await supabase.storage.from('subcontractor-docs').uploadToSignedUrl(signed.path, signed.uploadToken, form.file, { contentType: signed.contentType });
      if (upErr) throw upErr;
      await post({ action: 'record', path: signed.path, expiresAt: form.expiresAt, carrier: form.carrier.trim(), policy: form.policy.trim() });
      setForm(EMPTY);
      onDone();
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} noValidate>
      <div className="mcw-section-label">{docTypeLabel(item.doc_type)}: {STATE[item.status] || item.status}</div>
      {!['pending', 'ok'].includes(item.status) && (
        <>
          <label htmlFor={id('file')}>Certificate (PDF or photo) *</label>
          <input id={id('file')} type="file" accept={COMPLIANCE_FILE_ACCEPT} onChange={e => set('file', e.target.files[0] || null)} />
          <label htmlFor={id('exp')}>Expiration date *</label>
          <input id={id('exp')} type="date" value={form.expiresAt} onChange={e => set('expiresAt', e.target.value)} />
          <div className="mcw-two-col">
            <div><label htmlFor={id('car')}>Carrier</label><input id={id('car')} value={form.carrier} onChange={e => set('carrier', e.target.value)} /></div>
            <div><label htmlFor={id('pol')}>Policy number</label><input id={id('pol')} value={form.policy} onChange={e => set('policy', e.target.value)} /></div>
          </div>
          {error && <div className="mcw-error" role="alert">{error}</div>}
          <button className="mcw-submit" type="submit" disabled={busy}>{busy ? 'Uploading…' : 'Upload certificate'}</button>
        </>
      )}
      <div className="mcw-tick-rule" />
    </form>
  );
}

export default function CoiUploadPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/coi-upload?token=${encodeURIComponent(token)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setData(body);
    } catch (err) {
      setFailed(err.message || 'This link is not valid or has expired.');
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  return (
    <Chrome>
      <section className="mcw-hero">
        <div className="mcw-hero-inner">
          <div className="mcw-eyebrow">For Insurance Agents</div>
          <h1>Certificates of Insurance</h1>
          {data && <p>For {data.companyName}. List McLoud Contracting, LLC as certificate holder.</p>}
        </div>
      </section>
      <div className="mcw-form-wrap">
        {failed && <div className="mcw-error" role="alert">{failed}</div>}
        {!data && !failed && <p role="status">Loading…</p>}
        {data && !data.items.length && <p>No certificates are needed right now. Thank you.</p>}
        {data?.items.map(item => <Certificate key={item.doc_type} token={token} item={item} onDone={load} />)}
      </div>
    </Chrome>
  );
}
