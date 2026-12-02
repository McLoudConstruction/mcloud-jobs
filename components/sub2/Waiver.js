'use client';
// Reading and signing one lien waiver. The document is the English wording the
// database wrote; the screen around it follows the reader's language.
import { useState } from 'react';
import { useSub } from './SubShell';
import { Dialog } from './ui';
import SignaturePad from '../SignaturePad';
import { signWords } from './signWords';
import { jobLine } from './names';
import { amountMatches } from '../../lib/sub/logic';
import { fmtDayFull } from '../../lib/sub/i18n';
import { fmtMoney } from '../../lib/format';
import { supabase } from '../../lib/supabaseClient';

export default function Waiver({ waiver, onClose }) {
  const { t, tOr, lang, jobs, role, reload } = useSub();
  const [amount, setAmount] = useState('');
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const asked = waiver.status === 'requested' && role === 'admin';

  async function run(name, args, message) {
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc(name, args);
    setBusy(false);
    if (err) { setError(err.message); return; }
    setDone(message);
    reload();
  }

  return (
    <Dialog title={t('waiver')} onClose={onClose}>
      <p><strong>{tOr(`waiver_${waiver.waiver_type}`, t('waiver'))}</strong><br />{jobLine(jobs[waiver.job_id], t)}</p>
      <p className="sb-amount">{fmtMoney(waiver.payment_amount)}</p>
      <p className="sb-muted">{t('throughDate', { date: fmtDayFull(lang, waiver.through_date) })}{asked && waiver.due_date ? ` · ${t('signBy', { date: fmtDayFull(lang, waiver.due_date) })}` : ''}</p>
      <p className="sb-small">{t('waiverIntro')}</p>
      {lang === 'es' && <p className="sb-small"><strong>{t('waiverEnglish')}</strong></p>}
      <div className="pt-card sb-pre sb-small" lang="en" style={{ maxHeight: 320, overflowY: 'auto' }} tabIndex={0}>{waiver.body_text}</div>

      {done ? <p className="sb-ok" role="status">{done}</p> : (
        <>
          {!asked && <p className="sb-state">{t(`wst_${waiver.status}`)}</p>}
          {waiver.status === 'rejected' && waiver.reject_reason && <p>{t('youTold', { note: waiver.reject_reason })}</p>}
          {waiver.signature?.signature && (
            <div className="sb-sig"><img src={waiver.signature.signature} alt={t('yourSignature')} /><p className="sb-muted">{t('signedBy', { name: waiver.signature.name || '', date: fmtDayFull(lang, waiver.signed_at || waiver.signature.date) })}</p></div>
          )}
          {asked && !disputing && (
            <>
              <label htmlFor="waiverAmount">{t('typeAmount', { amount: fmtMoney(waiver.payment_amount) })}</label>
              <input id="waiverAmount" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
              {amountMatches(amount, waiver.payment_amount) ? (
                <div style={{ marginTop: 14 }}>
                  <SignaturePad label={t('yourSignature')} saving={busy} showTitle requireTitle titlePlaceholder={t('sigTitle')} words={signWords(t)} saveLabel={t('doWaiverGo')}
                    onSave={payload => payload && run('sign_lien_waiver', { target_waiver_id: waiver.id, signature_payload: payload, confirmed_amount: Number(waiver.payment_amount) }, t('waiverSigned'))} />
                </div>
              ) : <p className="sb-muted sb-small">{t('sigAfterAmount')}</p>}
              <p><button type="button" className="sb-link" onClick={() => setDisputing(true)}>{t('somethingWrong')}</button></p>
            </>
          )}
          {asked && disputing && (
            <>
              <label htmlFor="waiverNote">{t('whatChange')}</label>
              <textarea id="waiverNote" value={note} onChange={e => setNote(e.target.value)} />
              <div className="sb-actions">
                <button type="button" className="sb-btn primary" disabled={busy || !note.trim()} onClick={() => run('dispute_lien_waiver', { target_waiver_id: waiver.id, note_in: note.trim() }, t('waiverSent'))}>{busy ? t('sending') : t('sendToOffice')}</button>
                <button type="button" className="sb-btn" onClick={() => setDisputing(false)}>{t('cancel')}</button>
              </div>
            </>
          )}
        </>
      )}
      {error && <p className="sb-error" role="alert">{error}</p>}
      <div className="sb-actions"><button type="button" className="sb-btn" onClick={onClose}>{t('back')}</button></div>
    </Dialog>
  );
}
