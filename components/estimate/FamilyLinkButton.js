'use client';
// Lets a customer send family a link they can read and comment on. It cannot
// pick, approve, sign or pay.
import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { askConfirm } from '../../lib/dialogs';

export default function FamilyLinkButton({ jobId, proposalId }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  async function call(extra = {}) {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/share-links/family', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ jobId, proposalId, ...extra }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'That did not work. Please try again.');
    return body;
  }

  async function run(extra, done) {
    setBusy(true); setNote('');
    try { done(await call(extra)); } catch (err) { setNote(err.message); } finally { setBusy(false); }
  }

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Our project estimate', url: link.url });
      else { await navigator.clipboard.writeText(link.url); setNote('Link copied.'); }
    } catch { /* cancelled */ }
  }

  return (
    <div className="cx-family cx-noprint">
      {!open ? (
        <button type="button" className="cx-btn" onClick={() => { setOpen(true); run({}, setLink); }}>Share with family</button>
      ) : (
        <div className="cx-card">
          <h3>Share with family</h3>
          <p>Anyone with this link can read your estimate, including prices, and leave comments. They cannot make selections, approve, sign or pay.</p>
          {link && (
            <>
              <input className="cx-input" readOnly value={link.url} aria-label="Family link" onFocus={e => e.target.select()} />
              <div className="cx-row">
                <button type="button" className="cx-btn cx-btn-small cx-btn-primary" onClick={share}>Send link</button>
                <button type="button" className="cx-btn cx-btn-small" disabled={busy} onClick={async () => { if ((await askConfirm('Turn this link off? Anyone who has it will lose access.'))) run({ revoke: true }, () => { setLink(null); setOpen(false); }); }}>Turn off</button>
              </div>
            </>
          )}
          {busy && <p role="status">Working…</p>}
          {note && <p role="status" className="cx-muted">{note}</p>}
          <button type="button" className="cx-ask" onClick={() => setOpen(false)}>Close</button>
        </div>
      )}
    </div>
  );
}
