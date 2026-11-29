'use client';
// Questions on estimate items, for a signed in person or a family link.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { threadsByItem } from '../../lib/itemThreads';

export function useSignedInComments({ jobId, job, session, isAdmin, enabled }) {
  const [messages, setMessages] = useState([]);
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('job_questions').select('*').eq('job_id', jobId).not('context_id', 'is', null).order('created_at');
    // Stays hidden until migration 188 has been run.
    if (error) return;
    setMessages(data || []);
    setReady(true);
  }, [jobId]);

  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const channel = supabase.channel(`estimate-questions-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_questions', filter: `job_id=eq.${jobId}` }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [enabled, jobId, load]);

  async function send({ item, message }) {
    const { error } = await supabase.from('job_questions').insert({
      job_id: jobId,
      customer_email: isAdmin ? job?.customer_email || job?.billing_email || '' : session.user.email,
      sender: isAdmin ? 'admin' : 'customer',
      message,
      context_kind: item.kind,
      context_id: item.id,
      context_label: String(item.label || '').slice(0, 200),
    });
    if (error) return error.message;
    await load();
    return null;
  }

  if (!ready) return null;
  return { threads: threadsByItem(messages), send, askName: false, isAdmin };
}

export function useFamilyComments({ token, enabled }) {
  const [messages, setMessages] = useState([]);
  const load = useCallback(async () => {
    const res = await fetch(`/api/public/share/${token}/comments`);
    if (res.ok) setMessages((await res.json()).messages || []);
  }, [token]);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);

  async function send({ item, message, name }) {
    const res = await fetch(`/api/public/share/${token}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, message, context: { kind: item.kind, id: item.id } }),
    });
    if (!res.ok) return (await res.json().catch(() => ({}))).error || 'Your comment did not send.';
    await load();
    return null;
  }

  if (!enabled) return null;
  return { threads: threadsByItem(messages), send, askName: true, isAdmin: false };
}
