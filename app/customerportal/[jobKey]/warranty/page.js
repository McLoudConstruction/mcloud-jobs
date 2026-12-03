'use client';
// Portal v3 warranty and issues: three-step report (photos, where and what,
// how soon), plus Looks good / Not yet on fixes.
import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { usePortalAuth } from '../../../../lib/usePortalAuth';
import usePortalV3 from '../../../../lib/usePortalV3';
import { uploadPunchPhotoFile } from '../../../../lib/punchPhotos';
import { fmtPunchDate } from '../../../../lib/punch';
import { warrantyLine, isCovered, claimDescription, ISSUE_LABEL, URGENCY } from '../../../../lib/portalWarranty';
import PortalShell from '../../../../components/portal/PortalShell';
import PunchPhotos from '../../../../components/PunchPhotos';
import LoadingScreen from '../../../../components/LoadingScreen';

function ReportFlow({ job, onDone }) {
  const [step, setStep] = useState(1);
  const [files, setFiles] = useState([]);
  const [where, setWhere] = useState('');
  const [what, setWhat] = useState('');
  const [details, setDetails] = useState('');
  const [urgency, setUrgency] = useState('whenever');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);

  async function send() {
    setBusy(true); setError('');
    const { data: id, error: err } = await supabase.rpc('submit_warranty_claim', {
      target_job_id: job.job_id, title_in: what.trim(), description_in: claimDescription(details, urgency), location_in: where.trim() || null,
    });
    if (err) { setBusy(false); setError(err.message); return; }
    let failed = 0;
    for (const f of files) { try { await uploadPunchPhotoFile({ id, job_id: job.job_id }, f); } catch { failed += 1; } }
    setBusy(false);
    onDone(failed ? `We got your report. ${failed} photo${failed === 1 ? '' : 's'} did not upload; you can add ${failed === 1 ? 'it' : 'them'} below.` : 'We got your report. We will reply soon.');
  }

  return (
    <section className="pt-card" aria-labelledby="rep-h">
      <p className="pt-kicker">Step {step} of 3</p>
      {step === 1 && (<>
        <h2 id="rep-h">Show us.</h2>
        <p className="pt-quiet">A photo or two helps most. You can skip this.</p>
        <input ref={input} type="file" accept="image/*" multiple capture="environment" className="cx-sr" onChange={e => setFiles(f => [...f, ...Array.from(e.target.files || [])].slice(0, 6))} aria-label="Add photos" />
        <button type="button" className="pt-go" onClick={() => input.current?.click()}>{files.length ? 'Add more photos' : 'Take or choose photos'}</button>
        {files.length > 0 && <p className="pt-quiet">{files.length} photo{files.length === 1 ? '' : 's'} ready. <button type="button" className="cx-link" onClick={() => setFiles([])}>Remove all</button></p>}
      </>)}
      {step === 2 && (<>
        <h2 id="rep-h">Where and what.</h2>
        <label htmlFor="iw">Where is it?</label>
        <input id="iw" className="pt-input" value={where} onChange={e => setWhere(e.target.value)} placeholder="e.g. Kitchen, left of the sink" />
        <label htmlFor="ih">What is wrong?</label>
        <input id="ih" className="pt-input" value={what} onChange={e => setWhat(e.target.value)} placeholder="e.g. Cabinet door is sagging" required />
        <label htmlFor="id">Anything else we should know?</label>
        <textarea id="id" rows={3} className="pt-textarea" value={details} onChange={e => setDetails(e.target.value)} />
      </>)}
      {step === 3 && (<>
        <h2 id="rep-h">How soon?</h2>
        <div role="radiogroup" aria-label="How soon">
          {URGENCY.map(u => (
            <label key={u.key} className="pt-radio"><input type="radio" name="urg" checked={urgency === u.key} onChange={() => setUrgency(u.key)} /> {u.label}</label>
          ))}
        </div>
        {error && <p role="alert" className="pt-quiet">{error}</p>}
      </>)}
      <div className="pt-row2">
        {step > 1 && <button type="button" className="cx-link" onClick={() => setStep(step - 1)}>Back</button>}
        {step < 3 && <button type="button" className="pt-go" onClick={() => setStep(step + 1)} disabled={step === 2 && !what.trim()}>Next</button>}
        {step === 3 && <button type="button" className="pt-go" onClick={send} disabled={busy || !what.trim()}>{busy ? 'Sending…' : 'Send to McLoud'}</button>}
      </div>
    </section>
  );
}

export default function WarrantyPage() {
  const { jobKey } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [warranty, setWarranty] = useState(undefined);
  const [items, setItems] = useState([]);
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState('');
  const [notYet, setNotYet] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/warranty'); }, [loaded, flag, router]);
  useEffect(() => { if (loaded && flag && !job && jobs[0]) router.replace(`/customerportal/${jobs[0].slug}/warranty`); }, [loaded, flag, job, jobs, router]);

  const load = useCallback(async () => {
    if (!job?.job_id) return;
    const [{ data: w }, { data: list }] = await Promise.all([
      supabase.from('warranties').select('status, start_date, end_date').eq('job_id', job.job_id).maybeSingle(),
      supabase.from('punch_items').select('id, job_id, kind, title, description, location, status, created_at, resolution_note, declined_reason').eq('job_id', job.job_id).eq('customer_visible', true).eq('kind', 'warranty').order('created_at', { ascending: false }),
    ]);
    setWarranty(w || null); setItems(list || []);
  }, [job?.job_id]);
  useEffect(() => { load(); }, [load]);

  async function respond(item, accepted) {
    setBusy(true);
    const { error } = await supabase.rpc('respond_punch_resolution', { target_item_id: item.id, accepted, note_in: accepted ? null : note });
    setBusy(false);
    if (!error) { setNotYet(null); setNote(''); load(); }
  }

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null || warranty === undefined) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening warranty…</p></PortalShell>;
  if (flag === false || !job) return null;

  const today = new Date().toISOString().slice(0, 10);
  const covered = isCovered(warranty, today);

  return (
    <PortalShell jobs={jobs} job={job} active="now">
      <p className="pt-kicker"><a className="cx-link" href={`/customerportal/${job.slug}`}>Back to now</a></p>
      <h1 className="pt-headline">Warranty and issues</h1>
      <p className="pt-quiet"><strong>{warrantyLine(warranty, today)}</strong>{warranty ? ` (${fmtPunchDate(warranty.start_date)} to ${fmtPunchDate(warranty.end_date)})` : ''}</p>
      {notice && <p role="status" className="pt-quiet">{notice}</p>}
      {covered && !reporting && <p><button type="button" className="pt-go" onClick={() => { setReporting(true); setNotice(''); }}>Report an issue</button></p>}
      {!covered && warranty && <p className="pt-quiet">Need help with something? Call the office or send a message and we will see what we can do.</p>}
      {reporting && <ReportFlow job={job} onDone={m => { setReporting(false); setNotice(m); load(); }} />}
      {items.length > 0 && <h2 className="pt-sub">Your reports</h2>}
      {items.map(i => (
        <article key={i.id} className="pt-issue">
          <h3>{i.title}</h3>
          <p className="pt-by">{[i.location, `received ${fmtPunchDate(i.created_at)}`].filter(Boolean).join(' · ')} · <strong>{ISSUE_LABEL[i.status]}</strong></p>
          {i.resolution_note && i.status !== 'open' && <p><strong>What we did:</strong> {i.resolution_note}</p>}
          {i.status === 'declined' && i.declined_reason && <p>{i.declined_reason}</p>}
          <PunchPhotos item={i} canAdd={['open', 'in_progress'].includes(i.status)} />
          {i.status === 'resolved' && (notYet === i.id ? (
            <div className="pt-ask">
              <label htmlFor={`n-${i.id}`}>What is still not right?</label>
              <textarea id={`n-${i.id}`} rows={2} className="pt-textarea" value={note} onChange={e => setNote(e.target.value)} />
              <div className="pt-row2"><button type="button" className="pt-go" disabled={busy || !note.trim()} onClick={() => respond(i, false)}>Send</button><button type="button" className="cx-link" onClick={() => setNotYet(null)}>Cancel</button></div>
            </div>
          ) : (
            <div className="pt-row2"><button type="button" className="pt-go" disabled={busy} onClick={() => respond(i, true)}>Looks good</button><button type="button" className="cx-link" onClick={() => setNotYet(i.id)}>Not yet</button></div>
          ))}
        </article>
      ))}
      <p className="pt-noprint"><button type="button" className="cx-btn cx-btn-small" onClick={() => window.print()}>Print this page</button></p>
    </PortalShell>
  );
}
