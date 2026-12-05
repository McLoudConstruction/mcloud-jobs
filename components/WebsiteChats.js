'use client';
// Inbox, Website chats: the last conversations with the website chat assistant
// (owner only).
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { DEFAULT_TZ } from '../lib/consultSlots';

const muted = { fontSize: 12, color: 'var(--ink-soft)' };

export default function WebsiteChats() {
  const [tz, setTz] = useState(DEFAULT_TZ);
  const [chats, setChats] = useState(null);
  const [openChat, setOpenChat] = useState(null); // { id, messages }
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('app_settings').select('timezone').eq('id', 1).maybeSingle().then(({ data }) => setTz(data?.timezone || DEFAULT_TZ));
    supabase
      .from('chat_conversations')
      .select('id, started_at, last_message_at, user_message_count, escalated, escalation_reason, page_path, opportunity_id')
      .order('last_message_at', { ascending: false })
      .limit(25)
      .then(({ data, error: err }) => { if (err) setError(err.message); setChats(data || []); });
  }, []);

  async function toggleChat(id) {
    if (openChat?.id === id) { setOpenChat(null); return; }
    const { data } = await supabase.from('chat_conversations').select('messages').eq('id', id).maybeSingle();
    setOpenChat({ id, messages: data?.messages || [] });
  }

  return (
    <div className="card">
      <h3>Website chats</h3>
      <div style={{ ...muted, maxWidth: 640, marginBottom: 10 }}>
        The last 25 conversations. Read a few each week: the questions it could not answer are what to add to its knowledge.
      </div>
      {error && <div className="error-text" role="alert">{error}</div>}
      {!chats && <div style={muted}>Loading…</div>}
        {chats?.length === 0 && <div style={muted}>No chats yet.</div>}
        {(chats || []).map(c => (
          <div key={c.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
            <button
              type="button"
              onClick={() => toggleChat(c.id)}
              style={{ all: 'unset', cursor: 'pointer', display: 'flex', gap: 10, width: '100%', justifyContent: 'space-between', alignItems: 'center' }}
              aria-expanded={openChat?.id === c.id}
            >
              <span>
                {new Date(c.last_message_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz })}
                <span style={{ ...muted, marginLeft: 8 }}>
                  {c.user_message_count} message{c.user_message_count === 1 ? '' : 's'}{c.page_path ? ` · ${c.page_path}` : ''}
                </span>
              </span>
              <span style={{ display: 'inline-flex', gap: 6 }}>
                {c.opportunity_id && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: 'rgba(58,107,69,0.15)', color: '#3a6b45' }}>Lead</span>}
                {c.escalated && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: 'rgba(155,119,61,0.15)', color: 'var(--accent)' }}>Needs a person</span>}
              </span>
            </button>
            {c.escalated && c.escalation_reason && <div style={{ ...muted, marginTop: 2 }}>{c.escalation_reason}</div>}
            {openChat?.id === c.id && (
              <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                {openChat.messages.map((m, i) => (
                  <div key={i} style={{ fontSize: 13, whiteSpace: 'pre-wrap', padding: '6px 10px', borderRadius: 6, background: m.role === 'user' ? 'rgba(0,0,0,0.05)' : 'transparent', border: m.role === 'user' ? 'none' : '1px solid var(--line)' }}>
                    <strong>{m.role === 'user' ? 'Visitor' : 'Assistant'}:</strong> {m.content}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
