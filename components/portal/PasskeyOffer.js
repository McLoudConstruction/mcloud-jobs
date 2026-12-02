'use client';
// Once-only, never blocking. "Not now" hides it this visit; the second "Not now"
// stops it for good.
import { useEffect, useState } from 'react';
import { passkeysSupported, addPasskey, offerState, recordOffer } from '../../lib/passkeyClient';

export default function PasskeyOffer({ userId }) {
  const [show, setShow] = useState(false);
  const [seen, setSeen] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId || !passkeysSupported()) return;
    offerState(userId).then(({ prefs, hasPasskey }) => {
      if (hasPasskey || prefs?.offer_dismissed_at) return;
      setSeen(!!prefs?.offer_seen_at);
      setShow(true);
    });
  }, [userId]);

  async function setUp() {
    setBusy(true); setMsg('');
    try { await addPasskey(); setShow(false); setMsg('Face ID or fingerprint is ready for next time.'); }
    catch { setMsg('That did not go through. You can keep using your email link.'); }
    setBusy(false);
  }
  async function notNow() {
    setShow(false);
    await recordOffer(userId, seen ? { offer_dismissed_at: new Date().toISOString() } : { offer_seen_at: new Date().toISOString() });
  }

  if (!show) return msg ? <p className="pt-quiet" role="status">{msg}</p> : null;
  return (
    <section className="pt-offer" aria-label="Sign in faster">
      <p><strong>Use Face ID or fingerprint next time?</strong> No password or email link to wait for.</p>
      <div className="pt-row2">
        <button type="button" className="pt-go" onClick={setUp} disabled={busy}>{busy ? 'Setting up…' : 'Set up'}</button>
        <button type="button" className="cx-link" onClick={notNow}>Not now</button>
      </div>
      {msg && <p role="status" className="pt-by">{msg}</p>}
    </section>
  );
}
