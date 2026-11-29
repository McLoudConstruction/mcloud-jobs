'use client';
// "Ask a question" under a line, Choice or Option.
import { useState } from 'react';
import { authorLabel, MESSAGE_LIMIT } from '../../lib/itemThreads';

const when = v => new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const nameKey = 'mcloud-family-name';

export default function ItemThread({ item, comments }) {
  const messages = comments.threads[item.id] || [];
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [name, setName] = useState(() => {
    try { return window.localStorage.getItem(nameKey) || ''; } catch { return ''; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const verb = comments.askName ? 'Add a comment' : comments.isAdmin ? 'Reply or add a note' : 'Ask a question';

  async function submit(e) {
    e.preventDefault();
    if (!text.trim() || (comments.askName && !name.trim())) return;
    setBusy(true);
    setError('');
    const failed = await comments.send({ item, message: text.trim(), name: name.trim() });
    setBusy(false);
    if (failed) { setError(failed); return; }
    setText('');
    try { if (comments.askName) window.localStorage.setItem(nameKey, name.trim()); } catch { /* private browsing */ }
  }

  return (
    <div className="cx-thread cx-noprint">
      {messages.length > 0 && (
        <ul>{messages.map(m => <li key={m.id}><strong>{authorLabel(m)}</strong> <span className="cx-muted">{when(m.created_at)}</span><br />{m.message}</li>)}</ul>
      )}
      {!open
        ? <button type="button" className="cx-ask" onClick={() => setOpen(true)} aria-label={`${verb} about ${item.label}`}>{verb}</button>
        : (
          <form onSubmit={submit}>
            {comments.askName && <input className="cx-input" value={name} onChange={e => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={80} required />}
            <textarea className="cx-input" rows={3} value={text} onChange={e => setText(e.target.value)} placeholder={`About: ${item.label}`} aria-label={`${verb} about ${item.label}`} maxLength={MESSAGE_LIMIT} required />
            <div className="cx-row">
              <button type="submit" className="cx-btn cx-btn-small cx-btn-primary" disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button>
              <button type="button" className="cx-btn cx-btn-small" onClick={() => setOpen(false)}>Close</button>
            </div>
            {error && <p role="alert" className="cx-error">{error}</p>}
          </form>
        )}
    </div>
  );
}
