'use client';
// Where the emailed reset link lands. The link is only spent when the new
// password is saved, so a mail scanner opening it does not use it up.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabaseClient';
import AuthScreen from '../../../components/AuthScreen';
import PasswordInput from '../../../components/PasswordInput';

const EXPIRED = 'This reset link has expired or was already used. Ask for a new one from the sign in page.';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState(null); // null while reading the address
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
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
    const { error: saveError } = await supabase.auth.updateUser({ password });
    if (saveError) { setError(saveError.message); setSaving(false); return; }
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
