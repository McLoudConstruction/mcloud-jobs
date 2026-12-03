'use client';
// Insurance and documents: what is required, where each one stands, upload.
// An upload goes to the office to review before it replaces what is on file.
import { useCallback, useEffect, useState } from 'react';
import { useSub } from './SubShell';
import { Section, Rows, Row, Dialog, FileButton, useConfirm } from './ui';
import Agreement from './Agreement';
import { fileProblem } from './Invoice';
import { COMPLIANCE_DOC_TYPES, DOC_TYPE_BY_KEY, COMPLIANCE_FILE_ACCEPT, checkComplianceFile, safeFileName, openStorageDoc } from '../../lib/compliance';
import { fmtDayFull } from '../../lib/sub/i18n';
import { supabase } from '../../lib/supabaseClient';

function Upload({ type, onClose, onDone }) {
  const { t, tOr, company } = useSub();
  const def = DOC_TYPE_BY_KEY[type];
  const [form, setForm] = useState({ file: null, expires: '', carrier: '', policy: '', coverage: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function send(e) {
    e.preventDefault();
    const check = checkComplianceFile(form.file);
    if (!check.ok) { setError(form.file ? fileProblem(check, form.file, t) : t('chooseFile')); return; }
    if (def.needsExpiry && !form.expires) { setError(t('needExpiry')); return; }
    setBusy(true);
    setError('');
    const path = `compliance/${company.id}/${type}-${Date.now()}-${safeFileName(form.file.name)}`;
    try {
      const { error: upErr } = await supabase.storage.from('subcontractor-docs').upload(path, form.file, { contentType: check.contentType });
      if (upErr) throw upErr;
      const coverage = Number(String(form.coverage).replace(/[$,\s]/g, ''));
      const { error: rpcErr } = await supabase.rpc('submit_sub_compliance_doc_v2', {
        target_company_id: company.id, doc_type_in: type, storage_path_in: path, file_name_in: form.file.name,
        expires_at_in: form.expires || null, carrier_in: form.carrier.trim() || null, policy_number_in: form.policy.trim() || null,
        coverage_amount_in: form.coverage && Number.isFinite(coverage) ? coverage : null, effective_date_in: null,
      });
      if (rpcErr) { await supabase.storage.from('subcontractor-docs').remove([path]); throw rpcErr; }
      onDone();
    } catch (err) {
      setError(`${t('uploadFailed')} ${err.message || ''}`);
      setBusy(false);
    }
  }

  return (
    <Dialog title={tOr(`doc_${type}`, def.label)} onClose={onClose}>
      <form onSubmit={send} noValidate>
        <div className="sb-actions" style={{ marginTop: 0 }}>
          <FileButton accept={COMPLIANCE_FILE_ACCEPT} onFiles={([f]) => { setError(''); set('file', f); }}>{t('chooseFile')}</FileButton>
          {form.file && <span className="sb-small" style={{ overflowWrap: 'anywhere' }}>{form.file.name}</span>}
        </div>
        {def.needsExpiry && <><label htmlFor="dcExp">{t('expiryDate')}</label><input id="dcExp" type="date" value={form.expires} onChange={e => set('expires', e.target.value)} /></>}
        {def.insurance && (
          <>
            <div className="sb-two">
              <div><label htmlFor="dcCar">{t('carrier')}</label><input id="dcCar" value={form.carrier} onChange={e => set('carrier', e.target.value)} /></div>
              <div><label htmlFor="dcPol">{t('policy')}</label><input id="dcPol" value={form.policy} onChange={e => set('policy', e.target.value)} /></div>
            </div>
            <label htmlFor="dcCov">{t('coverage')}</label>
            <input id="dcCov" inputMode="decimal" value={form.coverage} onChange={e => set('coverage', e.target.value)} placeholder="$" />
          </>
        )}
        {error && <p className="sb-error" role="alert">{error}</p>}
        <div className="sb-actions">
          <button type="submit" className="sb-btn primary" disabled={busy}>{busy ? t('uploading') : t('submitReview')}</button>
          <button type="button" className="sb-btn" onClick={onClose}>{t('cancel')}</button>
        </div>
      </form>
    </Dialog>
  );
}

export default function Docs() {
  const { t, tOr, lang, company, summary, reload } = useSub();
  const [docs, setDocs] = useState([]);
  const [type, setType] = useState(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [confirm, confirmNode] = useConfirm(t);

  async function waiveLicense() {
    if (!(await confirm(t('noLicenseAsk'), t('noLicense')))) return;
    const { error: err } = await supabase.rpc('waive_sub_license', { target_company_id: company.id });
    if (err) { setError(err.message); return; }
    reload();
  }

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('sub_compliance_docs').select('*').eq('company_id', company.id).order('created_at', { ascending: false });
    if (err) { setError(err.message); return; }
    setDocs(data || []);
  }, [company.id]);
  useEffect(() => { load(); }, [load, summary]);

  async function view(doc) {
    try { await openStorageDoc(supabase, 'subcontractor-docs', doc.storage_path); } catch (err) { setError(err.message); }
  }

  const required = summary?.required || [];
  const requiredKeys = required.map(r => r.doc_type);
  const extras = COMPLIANCE_DOC_TYPES.filter(d => !requiredKeys.includes(d.key));
  const tone = s => (s === 'ok' || s === 'approved' ? 'green' : s === 'expiring' || s === 'pending' || s === 'pending_review' ? 'amber' : 'red');
  const others = docs.filter(d => !requiredKeys.includes(d.doc_type) && d.status !== 'superseded');

  return (
    <Section title={t('docsTitle')} id="docs">
      <p className="sb-muted sb-small" style={{ marginTop: 8 }}>{summary?.overall === 'exempt' ? t('docsExempt') : t('docsHelp')}</p>
      {sent && <p className="sb-ok" role="status">{t('docSent')}</p>}
      <ul className="sb-rows">
        {required.map(r => {
          if (r.doc_type === 'agreement') {
            return (
              <li key={r.doc_type} style={{ paddingBottom: 12 }}>
                <Row title={t('doc_agreement')} state={tOr(`dst_${r.status}`, r.status)} tone={tone(r.status)} />
                <Agreement signed={r.status === 'ok'} onSigned={() => { setSent(false); reload(); }} />
              </li>
            );
          }
          const doc = docs.find(d => d.id === r.doc_id);
          const turned = docs.find(d => d.doc_type === r.doc_type && d.status === 'rejected');
          return (
            <li key={r.doc_type} style={{ paddingBottom: 12 }}>
              <Row title={tOr(`doc_${r.doc_type}`, t('doc_other'))} meta={r.expires_at ? t('expiresOn', { date: fmtDayFull(lang, r.expires_at) }) : null} state={tOr(`dst_${r.status}`, r.status)} tone={tone(r.status)} />
              {turned?.reject_reason && ['missing', 'rejected'].includes(r.status) && <p className="sb-error sb-small">{turned.reject_reason}</p>}
              {r.renewal_pending && <p className="sb-state amber">{t('dst_pending')}</p>}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {r.status !== 'pending' && <button type="button" className={`sb-btn small${['ok', 'expiring'].includes(r.status) ? '' : ' primary'}`} onClick={() => { setSent(false); setType(r.doc_type); }}>{t(['ok', 'expiring', 'expired', 'insufficient'].includes(r.status) ? 'renew' : 'upload')}</button>}
                {doc && <button type="button" className="sb-btn small" onClick={() => view(doc)}>{t('view')}</button>}
                {r.doc_type === 'license' && r.status === 'missing' && (company.compliance_extra_types || []).includes('license') && <button type="button" className="sb-btn small" onClick={waiveLicense}>{t('noLicense')}</button>}
              </div>
            </li>
          );
        })}
      </ul>
      <Rows items={others.map(d => <li key={d.id}><Row onClick={() => view(d)} title={tOr(`doc_${d.doc_type}`, t('doc_other'))} meta={d.file_name} state={tOr(`dst_${d.status}`, d.status)} tone={tone(d.status)} /></li>)} />
      {extras.length > 0 && (
        <>
          <label htmlFor="dcOther">{t('otherDocs')}</label>
          <select id="dcOther" value="" onChange={e => { if (e.target.value) { setSent(false); setType(e.target.value); } }}>
            <option value="">…</option>
            {extras.map(d => <option key={d.key} value={d.key}>{tOr(`doc_${d.key}`, d.label)}</option>)}
          </select>
        </>
      )}
      {error && <p className="sb-error" role="alert">{error}</p>}
      {confirmNode}
      {type && <Upload type={type} onClose={() => setType(null)} onDone={() => { setType(null); setSent(true); load(); reload(); }} />}
    </Section>
  );
}
