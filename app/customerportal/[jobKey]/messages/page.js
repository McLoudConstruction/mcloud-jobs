'use client';
// Portal v3 Messages: threads, each about one thing. Opening the page marks
// the office's messages as seen.
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { usePortalAuth } from '../../../../lib/usePortalAuth';
import usePortalV3 from '../../../../lib/usePortalV3';
import { buildThreads } from '../../../../lib/portalMessages';
import { timeAgo } from '../../../../lib/portalRelative';
import { OFFICE_PHONE, OFFICE_TEL } from '../../../../lib/portalCopy';
import PortalShell from '../../../../components/portal/PortalShell';
import LoadingScreen from '../../../../components/LoadingScreen';

function Composer({ label, onSend, placeholder }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go() {
    if (!text.trim()) return;
    setBusy(true); setErr('');
    const ok = await onSend(text.trim());
    setBusy(false);
    if (ok) setText(''); else setErr('That did not send. Please try again or call the office.');
  }
  const id = `c-${label.replace(/\W+/g, '-')}`;
  return (
    <div className="pt-ask">
      <label htmlFor={id} className="cx-sr">{label}</label>
      <textarea id={id} rows={3} className="pt-textarea" value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} />
      <div className="pt-row2"><button type="button" className="pt-go" onClick={go} disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button></div>
      {err && <p role="alert" className="pt-by">{err}</p>}
    </div>
  );
}

export default function MessagesPage() {
  const { jobKey } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [rows, setRows] = useState(null);
  const [sentNote, setSentNote] = useState('');

  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/inbox'); }, [loaded, flag, router]);
  useEffect(() => { if (loaded && flag && !job && jobs[0]) router.replace(`/customerportal/${jobs[0].slug}/messages`); }, [loaded, flag, job, jobs, router]);

  const load = useCallback(async () => {
    if (!job?.job_id) return;
    const { data } = await supabase.from('job_questions').select('id, sender, message, created_at, context_kind, context_id, context_label, author_name, customer_read_at').eq('job_id', job.job_id).order('created_at', { ascending: true });
    setRows(data || []);
  }, [job?.job_id]);

  useEffect(() => {
    if (!job?.job_id) return undefined;
    load();
    supabase.rpc('mark_messages_seen', { target_job_id: job.job_id }).then(() => {}, () => {});
    const ch = supabase.channel(`pv3-msg-${job.job_id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'job_questions', filter: `job_id=eq.${job.job_id}` }, load).subscribe();
    return () => supabase.removeChannel(ch);
  }, [job?.job_id, load]);

  async function send(text, context) {
    const { error } = await supabase.from('job_questions').insert({
      job_id: job.job_id, sender: 'customer', customer_email: session.user.email, message: text,
      context_kind: context?.kind || null, context_id: context?.id ? String(context.id) : null, context_label: context?.label ? String(context.label).slice(0, 200) : null,
    });
    if (error) return false;
    setSentNote('Sent. We will reply soon.');
    await load();
    return true;
  }

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null || (job && !rows)) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening your messages…</p></PortalShell>;
  if (flag === false || !job) return null;

  const threads = buildThreads(rows);
  return (
    <PortalShell jobs={jobs} job={job} active="messages">
      <p className="pt-kicker">Messages</p>
      <h1 className="pt-headline">Ask us anything.</h1>
      <p className="pt-quiet">This goes straight to Stachys. Or call <a className="cx-link" href={OFFICE_TEL}>{OFFICE_PHONE}</a>.</p>
      {sentNote && <p role="status" className="pt-quiet">{sentNote}</p>}
      <Composer label="New message" placeholder="What is on your mind?" onSend={t => send(t, null)} />
      {threads.length === 0 && <p className="pt-quiet">No messages yet. When you ask about a photo, a payment or a selection, it shows up here next to that item.</p>}
      {threads.map(t => (
        <section key={t.key} className="pt-thread" aria-label={t.label}>
          <h2 className="pt-sub">{t.context ? `About: ${t.label}` : t.label}</h2>
          {t.messages.map(m => (
            <div key={m.id} className={`pt-msg ${m.sender === 'admin' ? 'office' : 'you'}`}>
              <p className="pt-msg-who">{m.sender === 'admin' ? 'Stachys' : (m.author_name || 'You')} · {timeAgo(m.created_at)}</p>
              <p>{m.message}</p>
            </div>
          ))}
          <details className="pt-reply"><summary>Reply</summary><Composer label={`Reply about ${t.label}`} placeholder="Write your reply" onSend={x => send(x, t.context)} /></details>
        </section>
      ))}
    </PortalShell>
  );
}
