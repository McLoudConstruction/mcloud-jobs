'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabaseClient';
import AuthScreen from '../../components/AuthScreen';
import PasswordInput from '../../components/PasswordInput';
import { useRouter } from 'next/navigation';
import { saveReturnPath, takeReturnPath } from '../../lib/returnPath';
import { passkeysSupported, signInWithPasskey } from '../../lib/passkeyClient';

export default function PortalLoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState('link'); // 'link' | 'password'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [canPasskey, setCanPasskey] = useState(false);
  useEffect(() => { setCanPasskey(passkeysSupported()); }, []);

  async function handlePasskey() {
    setError(''); setLoading(true);
    try { await signInWithPasskey(); router.replace(takeReturnPath() || '/customerportal/projects'); }
    catch { setError('That did not go through. Email yourself a sign-in link instead.'); }
    setLoading(false);
  }

  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get('next');
    if (next) saveReturnPath(next);
    // If already signed in (e.g. clicked the magic link and landed here), go straight in.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace(takeReturnPath() || '/customerportal/projects');
    });
  }, [router]);

  async function handleLinkSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    // Not supabase.auth.signInWithOtp() — that sends through Supabase
    // Auth's own built-in mailer, which is separate from every other
    // email in this app, heavily rate-limited, can silently drop sends,
    // and never shows up in Communications Log. This route generates the
    // same link server-side and sends it through Resend/SMTP like
    // everything else — see app/api/portal/magic-link/route.js.
    try {
      const res = await fetch('/api/portal/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, portalType: 'customer' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send sign-in link.');
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) setError('Incorrect email or password, or a password hasn\'t been set up yet on this account.');
    else router.replace(takeReturnPath() || '/customerportal/projects');
  }

  return (
    <AuthScreen>
        <h1>Project Portal</h1>
        <p className="sub">View your project updates, invoice, and questions.</p>

        {sent ? (
          <p style={{ fontSize: 13.5, color: 'var(--ink-soft)' }}>
            Check your email for a login link — it may take a minute or two to arrive. You can close this tab.
          </p>
        ) : (
          <>
            {canPasskey && (
              <button className="btn" type="button" onClick={handlePasskey} disabled={loading} style={{ width: '100%', justifyContent: 'center', marginBottom: 14 }}>
                Use Face ID or fingerprint
              </button>
            )}
            <div className="portal-mode-tabs">
              <button type="button" className={mode === 'link' ? 'active' : ''} onClick={() => { setMode('link'); setError(''); }}>Email me a link</button>
              <button type="button" className={mode === 'password' ? 'active' : ''} onClick={() => { setMode('password'); setError(''); }}>Sign in with password</button>
            </div>

            {mode === 'link' ? (
              <form onSubmit={handleLinkSubmit}>
                <label htmlFor="email">Email</label>
                <input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
                {error && <div className="error-text">{error}</div>}
                <button className="btn btn-primary" type="submit" disabled={loading} style={{ width: '100%', justifyContent: 'center', marginTop: 18 }}>
                  {loading ? 'Sending…' : 'Email me a login link'}
                </button>
              </form>
            ) : (
              <form onSubmit={handlePasswordSubmit}>
                <label htmlFor="pwEmail">Email</label>
                <input id="pwEmail" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
                <label htmlFor="password">Password</label>
                <PasswordInput id="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
                {error && <div className="error-text">{error}</div>}
                <button className="btn btn-primary" type="submit" disabled={loading} style={{ width: '100%', justifyContent: 'center', marginTop: 18 }}>
                  {loading ? 'Signing in…' : 'Sign in'}
                </button>
                <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 10 }}>
                  Haven't set a password yet? Use "Email me a link" once, then set one up from inside the portal.
                </div>
              </form>
            )}
          </>
        )}
    </AuthScreen>
  );
}
