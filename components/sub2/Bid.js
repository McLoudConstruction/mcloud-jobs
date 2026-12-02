'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import SubShell, { useSub } from './SubShell';
import { Section, FileButton, useConfirm } from './ui';
import { PhotoGrid } from './parts';
import Thread from './Thread';
import Elsewhere from './Elsewhere';
import { jobName } from './names';
import { bidState } from '../../lib/sub/logic';
import { fmtDayLong, fmtDayFull } from '../../lib/sub/i18n';
import { safeFileName, openStorageDoc } from '../../lib/compliance';
import { fmtMoney } from '../../lib/format';
import { supabase } from '../../lib/supabaseClient';

function useJobPhotos(ids) {
  const [photos, setPhotos] = useState([]);
  const key = (ids || []).join(',');
  useEffect(() => {
    let live = true;
    if (!key) { setPhotos([]); return undefined; }
    (async () => {
      const { data } = await supabase.from('job_photos').select('id, storage_path').in('id', key.split(','));
      const list = await Promise.all((data || []).map(async p => {
        const { data: s } = await supabase.storage.from('job-photos').createSignedUrl(p.storage_path, 3600);
        return { ...p, url: s?.signedUrl || null };
      }));
      if (live) setPhotos(list);
    })();
    return () => { live = false; };
  }, [key]);
  return photos;
}

function Form({ rfp }) {
  const { t, lang, reload } = useSub();
  const [form, setForm] = useState({ amount: '', duration: '', exclusions: '', notes: '' });
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirm, confirmNode] = useConfirm(t);
  const dirty = useRef(false);
  const state = bidState(rfp);
  const locked = ['won', 'lost', 'closed'].includes(state);

  const fill = useCallback(() => {
    setForm({ amount: rfp.proposal_amount ?? '', duration: rfp.proposal_duration || '', exclusions: rfp.proposal_exclusions || '', notes: rfp.proposal_text || '' });
    setFiles(Array.isArray(rfp.proposal_files) ? rfp.proposal_files : []);
  }, [rfp.proposal_amount, rfp.proposal_duration, rfp.proposal_exclusions, rfp.proposal_text, rfp.proposal_files]);
  // A background refresh must not wipe something being typed.
  useEffect(() => { if (!dirty.current) fill(); }, [rfp.id, rfp.responded_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => { dirty.current = true; setForm(f => ({ ...f, [k]: v })); };

  async function attach(list) {
    setBusy('upload');
    setError('');
    for (const file of list) {
      const path = `rfp-proposals/${rfp.id}/${Date.now()}-${safeFileName(file.name)}`;
      const { error: err } = await supabase.storage.from('subcontractor-docs').upload(path, file);
      if (err) { setError(`${t('uploadFailed')} ${err.message}`); break; }
      dirty.current = true;
      setFiles(f => [...f, { name: file.name, storage_path: path }]);
    }
    setBusy('');
  }

  async function send(e) {
    e.preventDefault();
    setError('');
    const clean = String(form.amount).replace(/[$,\s]/g, '');
    if (clean && !/^\d+(\.\d{1,2})?$/.test(clean)) { setError(t('bidBadAmount')); return; }
    if (!clean && !files.length) { setError(t('bidNeed')); return; }
    setBusy('send');
    const { error: err } = await supabase.rpc('submit_rfp_proposal', {
      target_recipient_id: rfp.id,
      proposal_text_in: form.notes.trim() || null,
      proposal_files_in: files,
      proposal_amount_in: clean ? Number(clean) : null,
      proposal_duration_in: form.duration.trim() || null,
      proposal_exclusions_in: form.exclusions.trim() || null,
    });
    setBusy('');
    if (err) { setError(err.message); return; }
    dirty.current = false;
    reload();
  }

  async function pass(passing) {
    if (passing && !(await confirm(t('passConfirm'), t('passBid')))) return;
    setBusy('pass');
    setError('');
    const { error: err } = await supabase.rpc('pass_on_rfp', { target_recipient_id: rfp.id, passing });
    setBusy('');
    if (err) { setError(err.message); return; }
    reload();
  }

  async function open(f) {
    try { await openStorageDoc(supabase, 'subcontractor-docs', f.storage_path); } catch (err) { setError(err.message); }
  }

  const fileList = (
    <ul className="sb-rows">
      {files.map((f, i) => (
        <li key={f.storage_path} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button type="button" className="sb-link" style={{ flex: 1, textAlign: 'left', overflowWrap: 'anywhere' }} onClick={() => open(f)}>{f.name}</button>
          {!locked && <button type="button" className="sb-btn small" onClick={() => { dirty.current = true; setFiles(files.filter((_, n) => n !== i)); }}>{t('remove')}</button>}
        </li>
      ))}
    </ul>
  );

  if (locked) {
    return (
      <Section title={t('yourBid')}>
        <dl className="sb-facts">
          {rfp.proposal_amount != null && <div><dt>{t('totalAmount')}</dt><dd className="sb-money">{fmtMoney(rfp.proposal_amount)}</dd></div>}
          {rfp.proposal_duration && <div><dt>{t('howLong')}</dt><dd>{rfp.proposal_duration}</dd></div>}
          {rfp.proposal_exclusions && <div><dt>{t('notIncluded')}</dt><dd className="sb-pre">{rfp.proposal_exclusions}</dd></div>}
          {rfp.proposal_text && <div><dt>{t('notes')}</dt><dd className="sb-pre">{rfp.proposal_text}</dd></div>}
        </dl>
        {fileList}
        {error && <p className="sb-error" role="alert">{error}</p>}
      </Section>
    );
  }

  if (state === 'passed') {
    return (
      <Section title={t('yourBid')}>
        <p>{t('passed')}</p>
        <div className="sb-actions"><button type="button" className="sb-btn" disabled={!!busy} onClick={() => pass(false)}>{t('unpass')}</button></div>
        {error && <p className="sb-error" role="alert">{error}</p>}
      </Section>
    );
  }

  return (
    <Section title={t('yourBid')}>
      {rfp.responded_at && <p className="sb-ok">{t('bidSentOn', { date: fmtDayFull(lang, rfp.responded_at) })}</p>}
      <form onSubmit={send} noValidate>
        <label htmlFor="bidAmount">{t('totalAmount')}</label>
        <input id="bidAmount" inputMode="decimal" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="$" style={{ fontFamily: "'McL Mono', monospace", fontSize: 22 }} />
        <label htmlFor="bidLength">{t('howLong')}</label>
        <input id="bidLength" value={form.duration} onChange={e => set('duration', e.target.value)} placeholder={t('howLongHint')} />
        <label htmlFor="bidOut">{t('notIncluded')}</label>
        <textarea id="bidOut" value={form.exclusions} onChange={e => set('exclusions', e.target.value)} placeholder={t('notIncludedHint')} />
        <label htmlFor="bidNotes">{t('notes')}</label>
        <textarea id="bidNotes" value={form.notes} onChange={e => set('notes', e.target.value)} />
        {fileList}
        <div className="sb-actions">
          <FileButton disabled={!!busy} multiple onFiles={attach}>{busy === 'upload' ? t('uploading') : t(files.length ? 'attachMore' : 'attach')}</FileButton>
        </div>
        {error && <p className="sb-error" role="alert">{error}</p>}
        <div className="sb-foot">
          <button type="submit" className="sb-btn primary big" disabled={!!busy}>{busy === 'send' ? t('sending') : t(rfp.responded_at ? 'updateBid' : 'sendBid')}</button>
          {!rfp.responded_at && <button type="button" className="sb-btn" disabled={!!busy} onClick={() => pass(true)}>{t('passBid')}</button>}
        </div>
      </form>
      {confirmNode}
    </Section>
  );
}

function Bid() {
  const { t, lang, role, rfps, jobs, company } = useSub();
  const { rfpId } = useParams();
  const rfp = rfps.find(r => r.id === rfpId);
  const photos = useJobPhotos(rfp?.photo_ids);
  const unseen = rfp?.status === 'sent' ? rfp.id : null;
  useEffect(() => { if (unseen) supabase.rpc('mark_rfp_viewed', { target_recipient_id: unseen }).then(() => {}, () => {}); }, [unseen]);

  if (role !== 'admin') return <div className="pt-center"><p>{t('notFound')}</p><Link className="sb-btn" href="/sub-portal/dashboard">{t('tabToday')}</Link></div>;
  if (!rfp) return <Elsewhere table="rfp_recipients" id={rfpId} />;
  const job = jobs[rfp.job_id];
  const state = bidState(rfp);

  return (
    <>
      <Link className="sb-back" href="/sub-portal/rfps">‹ {t('workTitle')}</Link>
      <p className="pt-kicker">{t('bid')} · {t(`step_${state}`)}</p>
      <h1 className="sb-title">{rfp.title}</h1>
      <p>{jobName(job, t)}{rfp.project_address ? <><br />{rfp.project_address}</> : null}</p>
      {state === 'due' && <p className="pt-banner"><strong>{rfp.expected_by ? t('bidDue', { date: fmtDayLong(lang, rfp.expected_by) }) : t('bidNoDue')}</strong></p>}
      {['won', 'lost', 'closed'].includes(state) && <p className="pt-banner">{t(state)}</p>}
      {rfp.description && <Section title={t('description')}><p className="sb-pre">{rfp.description}</p></Section>}
      {photos.length > 0 && <Section title={t('photos')}><PhotoGrid photos={photos} /></Section>}
      <Section title={t('questions')}><Thread companyId={company.id} jobId={rfp.job_id} recipientId={rfp.id} placeholder={t('questionHint')} /></Section>
      <Form key={rfp.id} rfp={rfp} />
    </>
  );
}

export default function BidScreen() {
  return <SubShell active="work"><Bid /></SubShell>;
}
