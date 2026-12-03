'use client';
// Portal v3 chooser: big tiles with the price effect on each, one clear
// button at the bottom. Picks can change until the office marks them ordered.
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../../../lib/supabaseClient';
import { usePortalAuth } from '../../../../../lib/usePortalAuth';
import usePortalV3 from '../../../../../lib/usePortalV3';
import { decideByLabel, priceEffect, optionName, selectionState } from '../../../../../lib/portalSelections';
import PortalShell from '../../../../../components/portal/PortalShell';
import LoadingScreen from '../../../../../components/LoadingScreen';

export default function ChooserPage() {
  const { jobKey, selectionId } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [sel, setSel] = useState(null);
  const [options, setOptions] = useState([]);
  const [urls, setUrls] = useState({});
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');

  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/selections'); }, [loaded, flag, router]);

  async function load() {
    const { data: s } = await supabase.from('material_selections').select('id, job_id, title, notes, why, decide_by, ordered_at, selected_option_id, status').eq('id', selectionId).maybeSingle();
    const { data: o } = await supabase.from('material_selection_options').select('id, brand, item, color, model_number, price_delta, care_note, photo_storage_path, display_order').eq('selection_id', selectionId).order('display_order');
    setSel(s || false); setOptions(o || []);
    setPick(p => p || s?.selected_option_id || null);
    (o || []).forEach(async opt => {
      if (!opt.photo_storage_path) return;
      const { data } = await supabase.storage.from('job-photos').createSignedUrl(opt.photo_storage_path, 3600);
      if (data) setUrls(prev => ({ ...prev, [opt.id]: data.signedUrl }));
    });
  }
  useEffect(() => { if (session) load(); /* eslint-disable-next-line */ }, [session, selectionId]);

  async function choose() {
    if (!pick) return;
    setBusy(true); setMsg('');
    const { error } = await supabase.rpc('choose_selection_option', { target_selection_id: selectionId, chosen_option_id: pick });
    setBusy(false);
    if (error) { setMsg(/ordered/i.test(error.message) ? 'We have already ordered this, so it can no longer be changed here. Call the office if you need a change.' : 'That did not save. Please try again or call the office.'); return; }
    await load();
    setMsg('Saved. You can change this until we order it.');
  }
  async function ask() {
    if (!question.trim() || !job) return;
    const { error } = await supabase.from('job_questions').insert({ job_id: job.job_id, sender: 'customer', customer_email: session.user.email, message: question.trim(), context_kind: 'selection', context_id: String(sel.id), context_label: sel.title.slice(0, 200) });
    if (!error) { setQuestion(''); setAsking(false); setMsg('Question sent. We will reply soon.'); }
  }

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null || sel === null) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening this choice…</p></PortalShell>;
  if (flag === false || !job) return null;
  if (sel === false) return <PortalShell jobs={jobs} job={job} active="selections"><p className="pt-quiet">We could not find that choice. <a className="cx-link" href={`/customerportal/${job.slug}/selections`}>Back to selections</a></p></PortalShell>;

  const today = new Date().toISOString().slice(0, 10);
  const locked = selectionState(sel) === 'ordered';
  const current = options.find(o => o.id === pick);
  const same = pick && pick === sel.selected_option_id;

  return (
    <PortalShell jobs={jobs} job={job} active="selections">
      <p className="pt-kicker"><a className="cx-link" href={`/customerportal/${job.slug}/selections`}>All selections</a></p>
      <h1 className="pt-headline">{sel.title}</h1>
      <p className="pt-quiet">{locked ? 'Ordered. This is final.' : decideByLabel(sel.decide_by, today)}{sel.why ? ` ${sel.why}` : sel.notes ? ` ${sel.notes}` : ''}</p>
      <div className="pt-tiles" role="radiogroup" aria-label={sel.title}>
        {options.map(o => (
          <button key={o.id} type="button" role="radio" aria-checked={pick === o.id} disabled={locked} className={`pt-tile${pick === o.id ? ' on' : ''}`} onClick={() => { setPick(o.id); setMsg(''); }}>
            {urls[o.id] ? <img src={urls[o.id]} alt={optionName(o)} /> : <span className="pt-tile-ph" aria-hidden="true" />}
            <span className="pt-tile-name">{optionName(o)}</span>
            {o.model_number && <span className="pt-tile-sub">{o.model_number}</span>}
            <span className="pt-tile-price">{priceEffect(o.price_delta)}</span>
            {o.care_note && <span className="pt-tile-sub">{o.care_note}</span>}
          </button>
        ))}
      </div>
      {options.length === 0 && <p className="pt-quiet">The options are being added. We will email you when they are ready.</p>}
      {current && Number(current.price_delta) !== 0 && <p className="pt-quiet">This choice changes your price by {priceEffect(current.price_delta)}. We will send it to you as a change order to review and approve before it is added.</p>}
      {msg && <p role="status" className="pt-quiet">{msg}</p>}
      {asking && (
        <div className="pt-ask">
          <label htmlFor="sq" className="cx-sr">Your question</label>
          <textarea id="sq" rows={3} className="pt-textarea" value={question} onChange={e => setQuestion(e.target.value)} placeholder="What would you like to know?" />
          <div className="pt-row2"><button type="button" className="pt-go" onClick={ask} disabled={!question.trim()}>Send question</button><button type="button" className="cx-link" onClick={() => setAsking(false)}>Cancel</button></div>
        </div>
      )}
      {!locked && options.length > 0 && (
        <div className="pt-sticky">
          <button type="button" className="pt-go" onClick={choose} disabled={!pick || busy || same}>
            {busy ? 'Saving…' : same ? 'Picked' : current ? `Choose ${optionName(current).toLowerCase()}` : 'Pick one above'}
          </button>
          <button type="button" className="cx-link" onClick={() => setAsking(a => !a)}>Ask</button>
        </div>
      )}
    </PortalShell>
  );
}
