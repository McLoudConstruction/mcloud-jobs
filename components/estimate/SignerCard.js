'use client';
// Staff choose who signs. Everyone else on the estimate can be sent a link to
// read it and ask questions.
import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { notify } from '../../lib/dialogs';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignerCard({ job, proposalId, onSaved }) {
  const [name, setName] = useState(job.signer_name || '');
  const [email, setEmail] = useState(job.signer_email || '');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const fallback = job.customer_email || job.billing_email || '';
  const dirty = name.trim() !== (job.signer_name || '') || email.trim() !== (job.signer_email || '');

  async function save(e) {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (address && !EMAIL.test(address)) { setNote('Check the email address.'); return; }
    setBusy('save'); setNote('');
    const { error } = await supabase.from('jobs').update({ signer_name: name.trim() || null, signer_email: address || null }).eq('id', job.id);
    setBusy('');
    if (error) { setNote(error.message); return; }
    setNote('Saved.');
    onSaved?.();
  }

  async function copyViewerLink() {
    setBusy('link'); setNote('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/share-links/family', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ jobId: job.id, proposalId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'The link could not be made.');
      try { await navigator.clipboard.writeText(body.url); setNote('Link copied. Anyone with it can read the estimate and ask questions. They cannot sign.'); } catch { notify(body.url); }
    } catch (err) { setNote(err.message); } finally { setBusy(''); }
  }

  return (
    <form className="cx-card cx-noprint" onSubmit={save}>
      <h3>Who signs</h3>
      <p>One person signs. Leave this blank to use {fallback || 'the email on the job'}.</p>
      <label htmlFor="signer-name">Signer name</label>
      <input id="signer-name" className="cx-input" value={name} onChange={e => setName(e.target.value)} />
      <label htmlFor="signer-email">Signer email</label>
      <input id="signer-email" className="cx-input" type="email" value={email} onChange={e => setEmail(e.target.value)} />
      {email.trim() && email.trim().toLowerCase() !== fallback.toLowerCase() && <p className="cx-muted">Send the estimate to this address too, so they receive the link.</p>}
      <div className="cx-row">
        <button type="submit" className="cx-btn cx-btn-small cx-btn-primary" disabled={!dirty || !!busy}>{busy === 'save' ? 'Saving…' : 'Save signer'}</button>
        <button type="button" className="cx-btn cx-btn-small" onClick={copyViewerLink} disabled={!!busy}>{busy === 'link' ? 'Working…' : 'Copy view and comment link'}</button>
      </div>
      {note && <p role="status" className="cx-muted">{note}</p>}
    </form>
  );
}
