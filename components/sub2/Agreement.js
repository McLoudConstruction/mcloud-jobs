'use client';
// Reading and signing the subcontractor agreement, with the same signature pad
// customers use. The wording signed is the English text from Settings.
import { useState } from 'react';
import { useSub } from './SubShell';
import { Dialog } from './ui';
import SignaturePad from '../SignaturePad';
import { parseAgreement } from '../../lib/subAgreement';
import { downloadSubAgreement } from '../../lib/subAgreementDownload';
import { supabase } from '../../lib/supabaseClient';
import { useSettings } from '../../lib/useSettings';

export default function Agreement({ signed, onSigned }) {
  const { t, company, role } = useSub();
  const { settings } = useSettings();
  const [doc, setDoc] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (role !== 'admin') return null;

  async function current() {
    const { data, error: err } = await supabase.rpc('sub_agreement_current', { target_company_id: company.id });
    if (err) throw err;
    return data;
  }

  async function run(fn) {
    setError('');
    setBusy(true);
    try { await fn(); } catch (err) { setError(err.message || t('loadFailed')); }
    setBusy(false);
  }

  const open = () => run(async () => setDoc(await current()));
  const download = () => run(async () => {
    const data = await current();
    await downloadSubAgreement({ settings, company, signature: data.signature, text: data.text });
  });

  const sign = sig => sig && run(async () => {
    const { error: err } = await supabase.rpc('sign_sub_agreement', {
      target_company_id: company.id, version_in: doc.version, signer_name_in: sig.name, signer_title_in: sig.title,
      signature_in: sig.signature, consent_version_in: sig.consent_text_version, stroke_length_in: sig.stroke_length,
      user_agent_in: navigator.userAgent,
    });
    if (err) throw err;
    setDoc(null);
    onSigned();
  });

  const text = doc ? parseAgreement(doc.text) : null;

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {signed
          ? <button type="button" className="sb-btn small" onClick={download} disabled={busy}>{t('signedCopy')}</button>
          : <button type="button" className="sb-btn small primary" onClick={open} disabled={busy}>{t('readSign')}</button>}
      </div>
      {error && !doc && <p className="sb-error" role="alert">{error}</p>}
      {doc && (
        <Dialog title={t('doc_agreement')} onClose={() => setDoc(null)}>
          <p className="sb-muted sb-small">{t('agreementEnglish')}</p>
          <div lang="en" style={{ maxHeight: '45vh', overflowY: 'auto', border: '1px solid var(--line, #ddd)', padding: 12, marginBottom: 16, fontSize: 13, lineHeight: 1.55 }} tabIndex={0}>
            {text.preface.map(p => <p key={p}>{p}</p>)}
            {text.clauses.map(([title, body]) => (
              <div key={title}><h3 style={{ fontSize: 13.5, margin: '14px 0 4px' }}>{title}</h3><p style={{ whiteSpace: 'pre-line', margin: 0 }}>{body}</p></div>
            ))}
          </div>
          <SignaturePad label={company.company_name} onSave={sign} saving={busy} defaultName={company.contact_name || ''} showTitle requireTitle titlePlaceholder={t('signTitle')} saveLabel={t('signAgreement')} />
          {error && <p className="sb-error" role="alert">{error}</p>}
          <div className="sb-actions"><button type="button" className="sb-btn" onClick={() => setDoc(null)}>{t('cancel')}</button></div>
        </Dialog>
      )}
    </div>
  );
}
