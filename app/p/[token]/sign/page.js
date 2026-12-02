'use client';
// Sign from the no login estimate link. A code sent to the signer's email
// confirms who is signing, then the contract is read and signed once.
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Shell from '../../../../components/estimate/Shell';
import SignContract from '../../../../components/contract/SignContract';
import { viewedDocument } from '../../../../components/estimate/ApprovePanel';
import { readPicks, signQuery } from '../../../../lib/signOnce';

const key = token => `sign-pass-${token}`;
const stored = { get: t => { try { return sessionStorage.getItem(key(t)) || ''; } catch { return ''; } },
  set: (t, v) => { try { if (v) sessionStorage.setItem(key(t), v); else sessionStorage.removeItem(key(t)); } catch { /* kept on screen only */ } } };

export default function PublicSignPage() {
  const { token } = useParams();
  const router = useRouter();
  const [doc, setDoc] = useState(null);
  const [logoUrl, setLogoUrl] = useState(null);
  const [picks, setPicks] = useState(null);
  const [pass, setPass] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const back = `/p/${token}`;

  useEffect(() => {
    const chosen = readPicks(window.location.search);
    fetch(`/api/public/share/${token}`)
      .then(async res => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'This link is not valid.');
        if (!body.signOnce) { router.replace(back); return; }
        const d = body.document;
        setPicks({ choiceId: chosen.choiceId || d.selection.choiceId, optionIds: chosen.optionIds || d.selection.optionIds });
        setDoc(d);
        setLogoUrl(body.logoUrl);
        setPass(stored.get(token));
      })
      .catch(err => setError(err.message));
  }, [token, router, back]);

  const call = useCallback(async payload => {
    const res = await fetch(`/api/public/share/${token}/sign`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Something went wrong. Please try again.');
    return body;
  }, [token]);

  const run = useCallback(async work => {
    setBusy(true);
    setError('');
    try { await work(); } catch (err) {
      setError(err.message);
      if (/confirm your email/i.test(err.message)) { stored.set(token, ''); setPass(''); setSentTo(''); setPreview(null); }
    } finally { setBusy(false); }
  }, [token]);

  useEffect(() => {
    if (!pass || !picks || preview || done) return;
    run(async () => setPreview((await call({ action: 'preview', pass, ...picks })).preview));
  }, [pass, picks, preview, done, run, call]);

  const sendCode = () => run(async () => { setSentTo((await call({ action: 'code' })).sentTo); setCode(''); });
  const checkCode = e => {
    e.preventDefault();
    run(async () => { const { pass: next } = await call({ action: 'check', code }); stored.set(token, next); setPass(next); });
  };
  const sign = signature => run(async () => {
    const result = await call({ action: 'sign', pass, ...picks, signature, digest: preview.digest, document: viewedDocument(doc, picks) });
    stored.set(token, '');
    setDone(result);
    window.scrollTo(0, 0);
  });

  if (done) {
    return (
      <Shell company={doc.company}>
        <div className="cx-section">
          <h1>Your contract is signed</h1>
          <p>Thank you. Your scope and price are locked in.</p>
          {done.invite === 'scheduled' && <p>Your project portal invitation will arrive by email at {done.inviteWhen}. Open it to set up your sign in and see your documents.</p>}
          {done.invite === 'sent' && <p>We emailed you an invitation to your project portal. Open it to set up your sign in and see your documents.</p>}
          {done.invite === 'active' && <p>Your documents are in your project portal.</p>}
          {done.invite === 'failed' && <p>We will email your portal invitation shortly.</p>}
          {done.depositDue && <p>We will send your deposit invoice shortly. It will also appear in your portal.</p>}
          {done.invite === 'active' && <a className="cx-btn cx-btn-primary" href={`/customerportal?next=${encodeURIComponent(`/customerportal/project/${done.jobId}`)}`}>Sign in to your project</a>}
        </div>
      </Shell>
    );
  }
  if (!doc) return <Shell><p className="cx-center" role={error ? 'alert' : 'status'}>{error || 'Opening your contract…'}</p></Shell>;
  if (preview) return <SignContract preview={preview} logoUrl={logoUrl} onSign={sign} saving={busy} error={error} backHref={`${back}${signQuery(picks)}`} />;

  return (
    <div className="cx-confirm">
      <Shell company={doc.company} back={<a className="cx-quiet" href={`${back}${signQuery(picks)}`}>Back to the estimate</a>}>
        <div className="cx-section">
          <h1>Confirm it is you</h1>
          {pass && !error ? <p role="status">Opening your contract…</p> : (
            <>
              {!sentTo ? (
                <>
                  <p>Before you sign, we send a 6 digit code to the email your estimate went to.</p>
                  <button type="button" className="cx-btn cx-btn-primary" onClick={sendCode} disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button>
                </>
              ) : (
                <form onSubmit={checkCode}>
                  <p role="status">We sent a 6 digit code to {sentTo}. It works for 15 minutes.</p>
                  <label htmlFor="sign-code">Code</label>
                  <input id="sign-code" className="cx-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={e => setCode(e.target.value)} />
                  <button type="submit" className="cx-btn cx-btn-primary" disabled={busy || code.replace(/\D/g, '').length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
                  <p className="cx-again">Did not get it? <button type="button" className="cx-quiet" onClick={sendCode} disabled={busy}>Send a new code</button></p>
                </form>
              )}
              {error && <div className="cx-notice cx-notice-warn" role="alert">{error}</div>}
              {pass && error && <button type="button" className="cx-btn" onClick={() => { stored.set(token, ''); setPass(''); setError(''); }}>Start over</button>}
            </>
          )}
        </div>
      </Shell>
    </div>
  );
}
