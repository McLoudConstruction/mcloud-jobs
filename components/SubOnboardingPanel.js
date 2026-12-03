'use client';
// Staff side of subcontractor onboarding: ask for documents, see where the
// follow up stands, and countersign or download the agreement.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { authedFetch } from '../lib/aiFetch';
import SignaturePad from './SignaturePad';
import { useSettings } from '../lib/useSettings';
import { downloadSubAgreement } from '../lib/subAgreementDownload';
import { fmtComplianceDate } from '../lib/compliance';
import { MAIN_POLICIES, POLICY_NAMES } from '../lib/insurancePolicies';

export async function requestSubDocuments(body) {
  const res = await authedFetch('/api/sub-onboarding/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not request the documents.');
  return data;
}

export function RequestDocuments({ companyId, onDone }) {
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState(null);
  const [form, setForm] = useState({ agentName: '', agentEmail: '', needsLicense: true });
  const [policies, setPolicies] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const [ob, co] = await Promise.all([
      supabase.from('sub_onboarding').select('*').eq('company_id', companyId).maybeSingle(),
      supabase.from('companies').select('agent_name, agent_email, compliance_extra_types, insurance_policies').eq('id', companyId).maybeSingle(),
    ]);
    setRow(ob.data || null);
    setPolicies(co.data?.insurance_policies || []);
    const waived = ob.data && !(co.data?.compliance_extra_types || []).includes('license');
    setForm({ agentName: co.data?.agent_name || '', agentEmail: co.data?.agent_email || '', needsLicense: !waived });
  }, [companyId]);
  useEffect(() => { load(); }, [load]);

  const hasCertificates = policies.some(p => MAIN_POLICIES.includes(p.type));

  async function send() {
    setBusy(true);
    setMessage('');
    try {
      if (hasCertificates) {
        const { error } = await supabase.from('companies').update({ insurance_policies: policies }).eq('id', companyId);
        if (error) throw error;
      }
      const result = await requestSubDocuments(hasCertificates ? { companyId, needsLicense: form.needsLicense } : { companyId, ...form });
      setMessage(result.failed.length ? `Did not send: ${result.failed.join('; ')}` : result.sent.length ? `Sent to ${result.sent.join(' and ')}.` : 'Nothing is outstanding.');
      setOpen(false);
      await load();
      if (onDone) await onDone();
    } catch (err) {
      setMessage(err.message);
    }
    setBusy(false);
  }

  const status = !row ? 'Opens their portal and asks for every document and a signed agreement.'
    : row.completed_at ? `Cleared ${fmtComplianceDate(row.completed_at)}.`
      : row.stalled_at ? 'Reminders have run out and documents are still outstanding.'
        : `Requested ${fmtComplianceDate(row.started_at)}. ${row.reminder_stage} of 3 reminders sent.`;

  // Not a <form>: this sits inside the Edit Subcontractor form.
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ color: 'var(--ink-soft)', marginBottom: 6 }}>{status}</div>
      {!open ? (
        <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>{row ? 'Request documents again' : 'Request documents'}</button>
      ) : (
        <div style={{ padding: 10, border: '1px solid var(--line)', borderRadius: 6 }}>
          {hasCertificates ? policies.map((p, i) => (MAIN_POLICIES.includes(p.type) ? (
            <div key={p.type} style={{ marginBottom: 6 }}>
              <label style={{ fontSize: 11 }}>{POLICY_NAMES[p.type]} {p.carried ? 'agent email' : ''}</label>
              {p.carried
                ? <input type="email" value={p.agent_email || ''} onChange={e => setPolicies(list => list.map((x, n) => (n === i ? { ...x, agent_email: e.target.value } : x)))} />
                : <div>Says exempt{p.exempt_reason ? `: ${p.exempt_reason}` : ''}. No certificate is requested.</div>}
            </div>
          ) : null)) : (
            <div className="two-col">
              <div><label style={{ fontSize: 11 }}>Insurance agent name</label><input value={form.agentName} onChange={e => setForm(f => ({ ...f, agentName: e.target.value }))} /></div>
              <div><label style={{ fontSize: 11 }}>Insurance agent email</label><input type="email" value={form.agentEmail} onChange={e => setForm(f => ({ ...f, agentEmail: e.target.value }))} /></div>
            </div>
          )}
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={form.needsLicense} onChange={e => setForm(f => ({ ...f, needsLicense: e.target.checked }))} />
            Ask for a trade license
          </label>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send request'}</button>
            <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-soft)', marginTop: 6 }}>Emails the subcontractor contact, and each agent for their own certificates.</div>
        </div>
      )}
      {message && <div role="status" style={{ marginTop: 6 }}>{message}</div>}
    </div>
  );
}

export function AgreementRow({ companyId, status }) {
  const { settings } = useSettings();
  const [signature, setSignature] = useState(null);
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('sub_agreement_signatures').select('*').eq('company_id', companyId).order('version', { ascending: false }).limit(1);
    if (err) setError(err.message);
    setSignature(data?.[0] || null);
  }, [companyId]);
  useEffect(() => { load(); }, [load, status]);

  async function download() {
    setError('');
    try {
      const { data: company, error: err } = await supabase.from('companies').select('*').eq('id', companyId).single();
      if (err) throw err;
      await downloadSubAgreement({ settings, company, signature });
    } catch (err) { setError(err.message || 'Could not make the copy.'); }
  }

  async function countersign(sig) {
    if (!sig) return;
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('countersign_sub_agreement', { signature_id: signature.id, name_in: sig.name, title_in: sig.title, image_in: sig.signature });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setSigning(false);
    await load();
  }

  return (
    <div style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
      <div style={{ fontWeight: 600 }}>Subcontractor agreement: {status === 'ok' ? 'Signed' : 'Waiting for their signature'}</div>
      {signature && (
        <>
          <div style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>
            {signature.signer_name}, {signature.signer_title} · {fmtComplianceDate(signature.signed_at)} · version {signature.version}
            {signature.countersigned_at ? ` · countersigned by ${signature.countersign_name}` : ' · not countersigned'}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button type="button" className="btn btn-sm" onClick={download}>Download PDF</button>
            {!signature.countersigned_at && !signing && <button type="button" className="btn btn-sm" onClick={() => setSigning(true)}>Countersign</button>}
          </div>
          {signing && (
            <div style={{ marginTop: 8 }}>
              <SignaturePad label="McLoud Contracting, LLC" onSave={countersign} saving={busy} showTitle requireTitle titlePlaceholder="Title" saveLabel="Countersign" />
              <button type="button" className="btn btn-sm" style={{ marginTop: 6 }} onClick={() => setSigning(false)}>Cancel</button>
            </div>
          )}
        </>
      )}
      {error && <div style={{ color: '#a13f3f' }}>{error}</div>}
    </div>
  );
}
