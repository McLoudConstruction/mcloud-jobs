'use client';
// Portal v3 Story: the dated feed of the project. Photos first, one line of
// what happened, and "Ask about this" on every update.
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { usePortalAuth } from '../../../../lib/usePortalAuth';
import usePortalV3 from '../../../../lib/usePortalV3';
import { buildStory, filterStory, STORY_FILTERS } from '../../../../lib/portalStory';
import { timeAgo } from '../../../../lib/portalRelative';
import { EMPTY } from '../../../../lib/portalCopy';
import PortalShell from '../../../../components/portal/PortalShell';
import PhotoViewer from '../../../../components/PhotoViewer';
import LoadingScreen from '../../../../components/LoadingScreen';

function Entry({ entry, job, onOpenPhoto }) {
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState('');
  const [state, setState] = useState('');
  async function send() {
    if (!text.trim()) return;
    setState('sending');
    const { error } = await supabase.from('job_questions').insert({
      job_id: job.job_id, sender: 'customer', customer_email: session.user.email, message: text.trim(),
      context_kind: entry.context?.kind || null, context_id: entry.context?.id ? String(entry.context.id) : null, context_label: (entry.context?.label || entry.title || '').slice(0, 200),
    });
    setState(error ? 'error' : 'sent');
    if (!error) { setText(''); setAsking(false); }
  }
  return (
    <article className="pt-entry">
      {entry.dayNumber ? <div className="pt-rail" aria-hidden="true">DAY {entry.dayNumber}</div> : <div className="pt-rail" aria-hidden="true" />}
      <div className="pt-entry-body">
        <h2 className="pt-entry-title">{entry.title}</h2>
        {entry.body && entry.body.split('\n\n').map((para, i) => <p key={i}>{para}</p>)}
        {entry.photos.length > 0 && (
          <div className="pt-strip">
            {entry.photos.slice(0, 3).map((p, i) => (
              <button key={p.id} type="button" onClick={() => onOpenPhoto(entry.photos, i)} aria-label={`Open photo ${i + 1} of ${entry.photos.length}`}>
                {p.url ? <img src={p.url} alt={p.caption || 'Project photo'} loading="lazy" /> : <span className="pt-ph" />}
                {i === 2 && entry.photos.length > 3 ? <span className="pt-more">+{entry.photos.length - 3}</span> : null}
              </button>
            ))}
          </div>
        )}
        <p className="pt-by">{entry.author ? `${entry.author} · ` : ''}{timeAgo(entry.at)}</p>
        {entry.context && !asking && state !== 'sent' && <button type="button" className="cx-link pt-askbtn" onClick={() => setAsking(true)}>Ask about this</button>}
        {state === 'sent' && <p className="pt-by" role="status">Question sent. We will reply soon.</p>}
        {asking && (
          <div className="pt-ask">
            <label htmlFor={`q-${entry.id}`} className="cx-sr">Your question</label>
            <textarea id={`q-${entry.id}`} rows={3} className="pt-textarea" value={text} onChange={e => setText(e.target.value)} placeholder="What would you like to know?" />
            <div className="pt-row2">
              <button type="button" className="pt-go" onClick={send} disabled={state === 'sending' || !text.trim()}>{state === 'sending' ? 'Sending…' : 'Send question'}</button>
              <button type="button" className="cx-link" onClick={() => setAsking(false)}>Cancel</button>
            </div>
            {state === 'error' && <p role="alert" className="pt-by">That did not send. Please try again or call the office.</p>}
          </div>
        )}
      </div>
    </article>
  );
}

export default function StoryPage() {
  const { jobKey } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [raw, setRaw] = useState(null);
  const [filter, setFilter] = useState('all');
  const [viewer, setViewer] = useState(null); // { items, index }

  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/documents'); }, [loaded, flag, router]);
  useEffect(() => { if (loaded && flag && !job && jobs[0]) router.replace(`/customerportal/${jobs[0].slug}/story`); }, [loaded, flag, job, jobs, router]);

  useEffect(() => {
    if (!job?.job_id) return undefined;
    let live = true;
    const id = job.job_id;
    Promise.all([
      supabase.from('job_updates').select('id, headline, work_completed, upcoming_work, issues_notes, update_date, created_at, sent_at').eq('job_id', id).eq('is_internal', false).not('sent_at', 'is', null),
      supabase.from('customer_visible_job_photos').select('id, storage_path, source_bucket, folder, caption, created_at').eq('job_id', id).order('created_at', { ascending: false }).limit(120),
      supabase.from('invoices').select('id, description, amount, status, paid_at, sent_at').eq('job_id', id),
      supabase.from('change_orders').select('id, amount, description, sent_at, declined_at, approved_at, is_mandatory').eq('job_id', id).not('sent_at', 'is', null),
    ]).then(async ([updates, photos, invoices, cos]) => {
      const withUrls = await Promise.all((photos.data || []).map(async p => {
        const { data } = await supabase.storage.from(p.source_bucket || 'job-photos').createSignedUrl(p.storage_path, 3600);
        return { ...p, url: data?.signedUrl || null };
      }));
      if (live) setRaw({ updates: updates.data || [], photos: withUrls, invoices: invoices.data || [], changeOrders: cos.data || [] });
    });
    return () => { live = false; };
  }, [job?.job_id]);

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null || (job && !raw)) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening your story…</p></PortalShell>;
  if (flag === false || !job) return null;

  const story = buildStory({ ...raw, startDate: job.start_date });
  const shown = filterStory(story, filter);
  const open = (photos, index) => setViewer({ items: photos.filter(p => p.url).map(p => ({ key: p.id, thumb: p.url, full: p.url })), index });

  return (
    <PortalShell jobs={jobs} job={job} active="story">
      <p className="pt-kicker">Story</p>
      <h1 className="pt-headline">Your project, day by day.</h1>
      <div className="pt-filters" role="tablist" aria-label="Filter the story">
        {STORY_FILTERS.map(f => <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>)}
      </div>
      {shown.length === 0 ? <p className="pt-quiet">{EMPTY.story}</p> : shown.map(e => <Entry key={e.id} entry={e} job={job} onOpenPhoto={open} />)}
      {story.length > 0 && <p className="pt-noprint"><button type="button" className="cx-btn cx-btn-small" onClick={() => window.print()}>Print project log</button></p>}
      {viewer && <PhotoViewer items={viewer.items} index={viewer.index} onClose={() => setViewer(null)} onNavigate={i => setViewer(v => ({ ...v, index: i }))} />}
    </PortalShell>
  );
}
