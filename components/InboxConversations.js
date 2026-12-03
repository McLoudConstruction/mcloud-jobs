'use client';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabaseClient';
import { authedFetch } from '../lib/aiFetch';
import { askConfirm } from '../lib/dialogs';
import InboxLight from './v2/InboxLight';

// The Inbox: one flat list of conversations, styled like Apple's Messages.
// Every communication the platform sends on a job files here —
//   • each email (documents, invites, RFPs, work orders, reminders, replies you
//     type here) is its own conversation, and replies from the other side file
//     into the conversation they answer;
//   • customer portal chat is one conversation per job;
//   • subcontractor messages are one conversation per company (or per RFP when
//     the message was about a specific request).
// Mail that isn't tied to a job (sub applications, sign-in links) files into the
// overall Inbox (no jobId) under "System".
// Each row shows who it's with, the topic ("Estimate Sent"), and when the last
// message went or came in. Pass jobId to limit it to one project.

function addressOf(v) {
  const first = (v || '').split(',')[0].trim();
  const m = first.match(/<([^>]+)>/);
  return (m ? m[1] : first).trim().toLowerCase();
}

function cleanSubject(subject) {
  return (subject || '').replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').replace(/\[(?:Project|Job) #[A-Za-z0-9-]+\]\s*/i, '').trim() || '(no subject)';
}

export default function InboxConversations({ session, jobId = null, job: scopedJob = null }) {
  const [emails, setEmails] = useState([]);
  const [portal, setPortal] = useState([]);
  const [subs, setSubs] = useState([]);
  const [jobsById, setJobsById] = useState({});
  const [companies, setCompanies] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedKey, setSelectedKey] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const scrollRef = useRef(null);
  const scopedJobRef = useRef(scopedJob);
  scopedJobRef.current = scopedJob;

  const load = useCallback(async () => {
    // Mail pulled in by the CRM email log (source 'crm_sync') lives on the
    // People, Property and Company records. It only joins the Inbox when it
    // is tied to a job, so the Inbox is not flooded with every conversation.
    let eq = supabase.from('email_messages').select('*').or('source.neq.crm_sync,job_id.not.is.null').order('received_at', { ascending: false }).limit(1000);
    let pq = supabase.from('job_questions').select('*').order('created_at', { ascending: false }).limit(1000);
    let sq = supabase.from('sub_messages').select('*, rfp_recipients(rfps(title, job_id))').order('created_at', { ascending: false }).limit(1000);
    if (jobId) { eq = eq.eq('job_id', jobId); pq = pq.eq('job_id', jobId); }
    const [e, p, s, c] = await Promise.all([
      eq, pq, sq,
      supabase.from('companies').select('id, company_name, contact_email'),
    ]);
    // A sub message belongs to a job directly, or through the RFP it was about.
    const subRows = (s.data || [])
      .map(m => ({ ...m, _job: m.job_id || m.rfp_recipients?.rfps?.job_id || null }))
      .filter(m => (jobId ? m._job === jobId : true));
    setEmails(e.data || []);
    setPortal(p.data || []);
    setSubs(subRows);
    setCompanies(c.data || []);

    const ids = [...new Set([...(e.data || []).map(m => m.job_id), ...(p.data || []).map(m => m.job_id), ...subRows.map(m => m._job)])].filter(Boolean);
    if (ids.length && !jobId) {
      const { data: js } = await supabase.from('jobs').select('id, project_number, customer_name, customer_email, billing_email').in('id', ids);
      setJobsById(Object.fromEntries((js || []).map(j => [j.id, j])));
    } else if (jobId && scopedJobRef.current) {
      setJobsById({ [jobId]: { id: jobId, ...scopedJobRef.current } });
    }
    setLoaded(true);
  }, [jobId]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`inbox-${jobId || 'all'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'email_messages' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_questions' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sub_messages' }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [load, jobId]);

  const conversations = useMemo(() => {
    const convs = [];
    const nameFor = (jid, address) => {
      const j = (jid && jobsById[jid]) || {};
      if ([j.customer_email, j.billing_email].some(x => (x || '').toLowerCase() === address) && j.customer_name) return j.customer_name;
      const co = companies.find(x => (x.contact_email || '').toLowerCase() === address);
      return co?.company_name || address;
    };

    // Email — every send starts its own conversation; replies (inbound, or our
    // own "Re:") file into the latest conversation with that person on that
    // subject.
    const latestByThread = new Map();
    const asc = [...emails].sort((a, b) => new Date(a.received_at) - new Date(b.received_at));
    for (const m of asc) {
      const out = m.direction === 'outbound';
      const address = addressOf(out ? m.to_email : m.from_email);
      if (!address) continue;
      const tkey = `${m.thread_key || m.job_id || 'system'}|${address}`;
      const isReply = !out || /^\s*(re|fwd?|fw)\s*:/i.test(m.subject || '');
      let conv = isReply ? latestByThread.get(tkey) : null;
      if (!conv) {
        conv = {
          key: `email:${m.id}`, channel: 'email', jobId: m.job_id, address,
          name: nameFor(m.job_id, address),
          topic: m.topic || cleanSubject(m.subject),
          msgs: [],
        };
        latestByThread.set(tkey, conv);
        convs.push(conv);
      }
      conv.msgs.push({
        id: m.id, out, at: m.received_at, subject: cleanSubject(m.subject), topic: out ? m.topic || null : null,
        text: m.body_text || m.snippet || '', unread: !out && !m.read,
      });
    }

    // Customer portal chat — one conversation per job.
    const portalByJob = new Map();
    for (const m of [...portal].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
      let conv = portalByJob.get(m.job_id);
      if (!conv) {
        const j = jobsById[m.job_id] || {};
        conv = { key: `portal:${m.job_id}`, channel: 'portal', jobId: m.job_id, address: m.customer_email || j.customer_email || '', name: j.customer_name || m.customer_email || 'Customer', topic: 'Portal Messages', msgs: [] };
        portalByJob.set(m.job_id, conv);
        convs.push(conv);
      }
      conv.msgs.push({ id: m.id, out: m.sender === 'admin', at: m.created_at, text: `${m.author_name ? `${m.author_name} (family link) ` : ''}${m.context_label ? `About "${m.context_label}": ` : ''}${m.message}`, unread: m.sender === 'customer' && !m.read_at });
    }

    // Subcontractor messages — one per company, or per RFP when it was about one.
    const subByKey = new Map();
    for (const m of [...subs].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
      const k = `${m.company_id}|${m.rfp_recipient_id || 'general'}`;
      let conv = subByKey.get(k);
      if (!conv) {
        const co = companies.find(x => x.id === m.company_id);
        const rfpTitle = m.rfp_recipients?.rfps?.title;
        conv = {
          key: `sub:${k}`, channel: 'sub', jobId: m._job, companyId: m.company_id, rfpRecipientId: m.rfp_recipient_id || null,
          address: co?.contact_email || '', name: co?.company_name || 'Subcontractor',
          topic: rfpTitle ? `RFP: ${rfpTitle}` : 'Sub Messages', msgs: [],
        };
        subByKey.set(k, conv);
        convs.push(conv);
      }
      conv.msgs.push({ id: m.id, out: m.sender === 'staff', at: m.created_at, text: m.message, unread: m.sender === 'sub' && !m.read_at });
    }

    return convs.map(c => {
      c.msgs.sort((a, b) => new Date(a.at) - new Date(b.at));
      return { ...c, last: c.msgs[c.msgs.length - 1], unread: c.msgs.filter(m => m.unread).length, project: jobsById[c.jobId]?.project_number || null };
    }).sort((a, b) => new Date(b.last.at) - new Date(a.last.at));
  }, [emails, portal, subs, jobsById, companies]);

  const selected = conversations.find(c => c.key === selectedKey) || null;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [selectedKey, selected?.msgs.length]);

  async function open(c) {
    setSelectedKey(c.key);
    setReply('');
    setError('');
    const ids = c.msgs.filter(m => m.unread).map(m => m.id);
    if (!ids.length) return;
    const now = new Date().toISOString();
    if (c.channel === 'email') await supabase.from('email_messages').update({ read: true }).in('id', ids);
    else if (c.channel === 'portal') await supabase.from('job_questions').update({ read_at: now }).in('id', ids);
    else await supabase.from('sub_messages').update({ read_at: now }).in('id', ids);
    load();
  }

  async function send(e) {
    e.preventDefault();
    if (!selected || !reply.trim() || sending) return;
    const text = reply.trim();
    setSending(true);
    setError('');
    try {
      if (selected.channel === 'email') {
        const lastSubject = selected.last.subject || selected.topic;
        const subject = /^\s*re\s*:/i.test(lastSubject) ? lastSubject : `Re: ${lastSubject}`;
        const res = await authedFetch('/api/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: selected.address, subject, text, topic: selected.topic,
            html: text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'),
            category: 'job_email', jobId: selected.jobId, sentBy: session?.user?.email || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to send.');
      } else if (selected.channel === 'portal') {
        const { error: insErr } = await supabase.from('job_questions').insert({
          job_id: selected.jobId, customer_email: selected.address || null, sender: 'admin', message: text,
        });
        if (insErr) throw new Error(insErr.message);
        const now = new Date().toISOString();
        const unanswered = portal.filter(m => m.job_id === selected.jobId && m.sender === 'customer' && !m.responded_at).map(m => m.id);
        if (unanswered.length) await supabase.from('job_questions').update({ responded_at: now, read_at: now }).in('id', unanswered);
      } else {
        const { error: insErr } = await supabase.from('sub_messages').insert({
          company_id: selected.companyId, job_id: selected.jobId || null, rfp_recipient_id: selected.rfpRecipientId,
          sender: 'staff', sender_email: session?.user?.email || null, message: text,
        });
        if (insErr) throw new Error(insErr.message);
      }
      setReply('');
      await load();
    } catch (err) {
      setError(err.message);
    }
    setSending(false);
  }

  // Deletes every message in the open conversation from the table its channel
  // lives in. Customer portal and sub messages are also seen by the other side,
  // so the confirm says they will disappear there too.
  async function deleteConversation() {
    if (!selected || deleting) return;
    const table = selected.channel === 'email' ? 'email_messages' : selected.channel === 'portal' ? 'job_questions' : 'sub_messages';
    const ids = selected.msgs.map(m => m.id);
    const count = ids.length;
    const shared = selected.channel === 'portal' ? ' The customer will no longer see them in their portal.' : selected.channel === 'sub' ? ' The subcontractor will no longer see them in their portal.' : '';
    if (!(await askConfirm(`Delete this conversation? ${count === 1 ? 'The 1 message in it' : `All ${count} messages in it`} will be permanently deleted.${shared} This cannot be undone.`))) return;
    setDeleting(true);
    setError('');
    // select('id') returns the rows actually removed, so a delete that RLS
    // silently blocked (zero rows) is reported instead of looking like success.
    const { data, error: delErr } = await supabase.from(table).delete().in('id', ids).select('id');
    if (delErr || (data || []).length === 0) {
      setError(`Delete failed: ${delErr?.message || 'no messages were removed.'}`);
      setDeleting(false);
      return;
    }
    setSelectedKey(null);
    setReply('');
    await load();
    setDeleting(false);
  }

  if (!loaded) return <div className="empty-state">Loading…</div>;

  return (
    <InboxLight
      conversations={conversations} selected={selected} jobId={jobId} onOpen={open} onBack={() => setSelectedKey(null)}
      reply={reply} setReply={setReply} onSend={send} sending={sending} error={error}
      onDelete={deleteConversation} deleting={deleting} scrollRef={scrollRef}
    />
  );
}
