'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import AuthScreen from '../../components/AuthScreen';
import PasswordInput from '../../components/PasswordInput';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [idle, setIdle] = useState(false);
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => { setIdle(new URLSearchParams(window.location.search).get('reason') === 'idle'); }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setError(error.message);
    } else {
      router.replace('/dashboard');
    }
  }

  async function handleForgot() {
    setError('');
    setNotice('');
    if (!email.trim()) { setError('Type your email above, then choose Forgot password.'); return; }
    setSending(true);
    try {
      const res = await fetch('/api/staff/forgot-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNotice(`If ${email.trim()} has a staff account, a reset link is on its way.`);
    } catch (err) {
      setError(err.message || 'Could not send the reset link. Try again.');
    }
    setSending(false);
  }

  return (
    <AuthScreen>
        <p className="sub center">{idle ? 'You were signed out after 12 hours without activity. Sign in to continue.' : 'Sign in to manage projects, estimates, and updates.'}</p>
        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required />
          <label htmlFor="password">Password</label>
          <PasswordInput id="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
          {error && <div className="error-text">{error}</div>}
          <button className="btn btn-primary" type="submit" disabled={loading} style={{ width: '100%', justifyContent: 'center', marginTop: 18 }}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <button type="button" className="login-link" onClick={handleForgot} disabled={sending}>{sending ? 'Sending…' : 'Forgot password?'}</button>
        {notice && <p className="login-note" role="status">{notice}</p>}
    </AuthScreen>
  );
}
