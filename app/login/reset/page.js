'use client';
// Where the emailed reset link lands. The link is only spent when the new
// password is saved, so a mail scanner opening it does not use it up.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabaseClient';
import AuthScreen from '../../../components/AuthScreen';
import PasswordInput from '../../../components/PasswordInput';
import CodeInput from '../../../components/CodeInput';
import { loadApps, enterCode, backupCodes } from '../../../lib/twoStep';
import BackupCodeInput from '../../../components/BackupCodeInput';

const EXPIRED = 'This reset link has expired or was already used. Ask for a new one from the sign in page.';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState(null); // null while reading the address
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [apps, setApps] = useState([]); // authenticator apps, known once the link is spent
  const [code, setCode] = useState('');
  const [lost, setLost] = useState(false); // using a backup code instead
  const [backup, setBackup] = useState('');
  const verified = useRef(false);

  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') || ''); }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    if (password !== again) { setError('The two passwords do not match.'); return; }
    setSaving(true);
    // A second try after a rejected password must not spend the link twice.
    if (!verified.current) {
      const { error: linkError } = await supabase.auth.verifyOtp({ token_hash: token, type: 'recovery' });
      if (linkError) { setError(EXPIRED); setSaving(false); return; }
      verified.current = true;
    }
    // With two step verification on, the emailed link alone cannot set a password.
    try {
      const found = await loadApps(supabase);
      if (found.length && lost) {
        setApps(found);
        if (!backup) { setError('Enter one of your backup codes, then save.'); setSaving(false); return; }
        await backupCodes(supabase, { action: 'use', code: backup });
        setApps([]);
        await supabase.auth.refreshSession().catch(() => {});
      } else if (found.length) {
        setApps(found);
        if (code.length !== 6) { setError('Enter the 6 digit code from your authenticator app, then save.'); setSaving(false); return; }
        await enterCode(supabase, found, code);
      }
    } catch (err) { setCode(''); setError(err.message); setSaving(false); return; }
    const { error: saveError } = await supabase.auth.updateUser({ password });
    if (saveError) { setError(lost ? `Two step verification is off now, but the password was not saved: ${saveError.message}. Ask for a new reset link if this repeats.` : saveError.message); setSaving(false); return; }
    router.replace('/dashboard');
  }

  return (
    <AuthScreen>
      <p className="sub center">Choose a new password.</p>
      {token === '' && <div className="error-text">{EXPIRED}</div>}
      {token && (
        <form onSubmit={handleSubmit}>
          <label htmlFor="newPassword">New password</label>
          <PasswordInput id="newPassword" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required />
          <label htmlFor="againPassword">Confirm new password</label>
          <PasswordInput id="againPassword" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} required />
          {apps.length > 0 && (
            <>
              {lost ? (
                <>
                  <label htmlFor="resetBackup">Backup code</label>
                  <BackupCodeInput id="resetBackup" value={backup} onChange={setBackup} autoFocus />
                  <p className="login-note">Using it turns two step verification off. Set it up again after you sign in.</p>
                </>
              ) : (
                <>
                  <label htmlFor="resetCode">Code from your authenticator app</label>
                  <CodeInput id="resetCode" value={code} onChange={setCode} autoFocus />
                </>
              )}
              <button type="button" className="login-link" onClick={() => { setLost(v => !v); setError(''); }}>{lost ? 'Use my authenticator app' : 'Lost your phone? Use a backup code'}</button>
            </>
          )}
          {error && <div className="error-text" role="alert">{error}</div>}
          <button className="btn btn-primary" type="submit" disabled={saving} style={{ width: '100%', justifyContent: 'center', marginTop: 18 }}>
            {saving ? 'Saving…' : 'Save password'}
          </button>
        </form>
      )}
      <Link className="login-link" href="/login" style={{ textAlign: 'center' }}>Back to sign in</Link>
    </AuthScreen>
  );
}
