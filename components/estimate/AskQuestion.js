'use client';
// One quiet "Ask a question" for the whole estimate, in place of a reply link
// on every line. Earlier messages stay visible so replies are never lost.
import { useEffect, useMemo, useRef, useState } from 'react';
import { authorLabel, MESSAGE_LIMIT } from '../../lib/itemThreads';
import { askTarget } from '../../lib/proposalLetter';

const when = v => new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const nameKey = 'mcloud-family-name';

export default function AskQuestion({ doc, choiceId, comments }) {
  const target = askTarget(doc, choiceId);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [name, setName] = useState(() => {
    try { return window.localStorage.getItem(nameKey) || ''; } catch { return ''; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useRef(null);

  const messages = useMemo(() => Object.values(comments?.threads || {}).flat()
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))), [comments]);

  useEffect(() => {
    if (!open) return undefined;
    field.current?.focus();
    const close = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  // Before the questions feature is on, or when nothing can hold a thread, a
  // plain email link is the fallback.
  if (!comments || !target) {
    return doc.company.email ? <p className="cx-noprint"><a className="cp-ask" href={`mailto:${doc.company.email}`}>Ask a question</a></p> : null;
  }

  const verb = comments.askName ? 'Add a comment' : comments.isAdmin ? 'Reply or add a note' : 'Ask a question';

  async function submit(e) {
    e.preventDefault();
    if (!text.trim() || (comments.askName && !name.trim())) return;
    setBusy(true);
    setError('');
    const failed = await comments.send({ item: target, message: text.trim(), name: name.trim() });
    setBusy(false);
    if (failed) { setError(failed); return; }
    setText('');
    try { if (comments.askName) window.localStorage.setItem(nameKey, name.trim()); } catch { /* private browsing */ }
  }

  return (
    <div className="cp-ask-wrap cx-noprint">
      {messages.length > 0 && (
        <ul className="cp-msgs" aria-label="Questions and replies">
          {messages.map(m => <li key={m.id}><strong>{authorLabel(m)}</strong> <span className="cx-muted">{when(m.created_at)}</span><br />{m.message}</li>)}
        </ul>
      )}
      {!open ? (
        <button type="button" className="cp-ask" onClick={() => setOpen(true)} aria-expanded="false">{verb}</button>
      ) : (
        <form onSubmit={submit}>
          {comments.askName && <input className="cx-input" value={name} onChange={e => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={80} required />}
          <textarea ref={field} className="cx-input" rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Your question for McLoud Construction" aria-label={verb} maxLength={MESSAGE_LIMIT} required />
          <div className="cx-row">
            <button type="submit" className="cx-btn cx-btn-primary" disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button>
            <button type="button" className="cx-btn" onClick={() => setOpen(false)}>Close</button>
          </div>
          {error && <p role="alert" className="cx-error">{error}</p>}
        </form>
      )}
    </div>
  );
}
