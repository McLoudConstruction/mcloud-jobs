'use client';
// Messages with McLoud Construction: the whole company thread, or the one
// about a single bid request.
import { useCallback, useEffect, useState } from 'react';
import { useSub } from './SubShell';
import { fmtStamp } from '../../lib/sub/i18n';
import { jobLine } from './names';
import { supabase } from '../../lib/supabaseClient';

export default function Thread({ companyId, jobId = null, recipientId = null, placeholder, chooseJob = false, startJob = '' }) {
  const { t, lang, jobs, role, reload } = useSub();
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState('');
  const [about, setAbout] = useState(startJob);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    let q = supabase.from('sub_messages').select('*').eq('company_id', companyId);
    if (recipientId) q = q.eq('rfp_recipient_id', recipientId);
    const { data, error: err } = await q.order('created_at', { ascending: false }).limit(200);
    if (err) { setError(err.message); return; }
    setMessages((data || []).reverse());
    if ((data || []).some(m => m.sender === 'staff' && !m.read_at)) {
      await supabase.rpc('mark_staff_messages_read', { target_company_id: companyId });
      reload();
    }
  }, [companyId, recipientId, reload]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`sub2-thread-${recipientId || companyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sub_messages', filter: recipientId ? `rfp_recipient_id=eq.${recipientId}` : `company_id=eq.${companyId}` }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [companyId, recipientId, load]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    const args = { target_company_id: companyId, target_job_id: (chooseJob ? about : jobId) || null, message_in: text.trim() };
    if (recipientId) args.target_rfp_recipient_id = recipientId;
    const { error: err } = await supabase.rpc('send_sub_message', args);
    setBusy(false);
    if (err) { setError(err.message); return; }
    setText('');
    load();
  }

  const options = Object.values(jobs).filter(j => !j.bidOnly);

  return (
    <>
      {messages && messages.length === 0 && <p className="sb-empty">{t('noMessages')}</p>}
      <ul className="sb-thread">
        {(messages || []).map(m => (
          <li key={m.id} className={`sb-msg${m.sender === 'staff' ? '' : ' mine'}`}>
            <small>{m.sender === 'staff' ? 'McLoud Construction' : role === 'admin' ? t('yourCompany') : t('you')} · {fmtStamp(lang, m.created_at)}</small>
            {!recipientId && m.job_id && jobs[m.job_id] && <small style={{ display: 'block' }}>{m.rfp_recipient_id ? `${t('aboutBid')}: ` : ''}{jobLine(jobs[m.job_id], t)}</small>}
            <p>{m.message}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={send} className="sb-compose">
        {chooseJob && options.length > 0 && (
          <>
            <label htmlFor="msgJob">{t('aboutProject')}</label>
            <select id="msgJob" value={about} onChange={e => setAbout(e.target.value)}>
              <option value="">{t('general')}</option>
              {options.map(j => <option key={j.id} value={j.id}>{jobLine(j, t)}</option>)}
            </select>
          </>
        )}
        <label htmlFor={`msg-${recipientId || 'all'}`} className="cx-sr">{placeholder}</label>
        <textarea id={`msg-${recipientId || 'all'}`} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} style={{ marginTop: 10 }} />
        {error && <p className="sb-error" role="alert">{error}</p>}
        <div className="sb-actions"><button type="submit" className="sb-btn primary" disabled={busy || !text.trim()}>{busy ? t('sending') : t('send')}</button></div>
      </form>
    </>
  );
}
