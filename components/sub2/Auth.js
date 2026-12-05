'use client';
// The way in: who are you, sign in, and a new password.
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import OutShell from './OutShell';
import { useLang } from './lang';
import { Segmented } from './ui';
import PasswordInput from '../PasswordInput';
import { supabase } from '../../lib/supabaseClient';

export function LandingScreen() {
  const words = useLang();
  const { t } = words;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function apply() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/public/subcontractor-application/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      router.push(`/subcontractor-apply/${data.token}`);
    } catch {
      setError(t('appStartFailed'));
      setBusy(false);
    }
  }

  const door = (title, sub) => <span><strong>{title}</strong><small>{sub}</small></span>;
  return (
    <OutShell words={words} signIn>
      <h1 className="sb-title">{t('portalName')}</h1>
      <p>{t('landingSub')}</p>
      <Link className="sb-door" href="/sub-portal/login?role=admin">{door(t('imAdmin'), t('imAdminSub'))}</Link>
      <Link className="sb-door" href="/sub-portal/login?role=crew">{door(t('imCrew'), t('imCrewSub'))}</Link>
      <button type="button" className="sb-door" onClick={apply} disabled={busy}>{door(t('imNew'), busy ? t('appStarting') : t('imNewSub'))}</button>
      {error && <p className="sb-error" role="alert">{error}</p>}
    </OutShell>
  );
}

function Login({ words }) {
  const { t } = words;
  const router = useRouter();
  const crew = useSearchParams().get('role') === 'crew';
  const [mode, setMode] = useState('link');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { supabase.auth.getSession().then(({ data }) => { if (data.session) router.replace('/sub-portal/dashboard'); }); }, [router]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim()) { setError(t('needEmail')); return; }
    setBusy(true);
    if (mode === 'password') {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false);
      if (err) setError(t('badLogin'));
      else router.replace('/sub-portal/dashboard');
      return;
    }
    try {
      // Sent by our own mail route so it is logged and delivered like other mail.
      const res = await fetch('/api/portal/magic-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim(), portalType: 'sub' }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNotice(t('linkSent', { email: email.trim() }));
    } catch (err) {
      setError(err.message || t('loadFailed'));
    }
    setBusy(false);
  }

  async function forgot() {
    setError('');
    setNotice('');
    if (!email.trim()) { setError(t('needEmail')); return; }
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/sub-portal/reset-password` });
    if (err) setError(err.message);
    else setNotice(t('resetSent', { email: email.trim() }));
  }

  return (
    <>
      <h1 className="sb-title">{t(crew ? 'crewSignIn' : 'signIn')}</h1>
      <Segmented label={t('signIn')} value={mode} onChange={v => { setMode(v); setError(''); setNotice(''); }} options={[{ value: 'link', label: t('emailLink') }, { value: 'password', label: t('password') }]} />
      {mode === 'link' && <p className="sb-muted">{t('linkHelp')}</p>}
      <form onSubmit={submit} noValidate>
        <label htmlFor="email">{t('email')}</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
        {mode === 'password' && <><label htmlFor="password">{t('password')}</label><PasswordInput id="password" showLabel={t('showPassword')} hideLabel={t('hidePassword')} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></>}
        {error && <p className="sb-error" role="alert">{error}</p>}
        {notice && <p className="sb-ok" role="status">{notice}</p>}
        <div className="sb-actions"><button type="submit" className="sb-btn primary big" style={{ width: '100%' }} disabled={busy}>{busy ? t('sending') : t(mode === 'link' ? 'emailLink' : 'signIn')}</button></div>
      </form>
      {mode === 'password' && <p><button type="button" className="sb-link" onClick={forgot}>{t('forgot')}</button></p>}
      <p><Link className="sb-back" href="/sub-portal">‹ {t('back')}</Link></p>
    </>
  );
}

export function LoginScreen() {
  const words = useLang();
  return <OutShell words={words} signIn><Suspense fallback={null}><Login words={words} /></Suspense></OutShell>;
}

export function ResetScreen() {
  const words = useLang();
  const { t } = words;
  const router = useRouter();
  const [state, setState] = useState('checking'); // checking | ok | bad | done
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) setState(s => (s === 'done' ? s : 'ok'));
    });
    supabase.auth.getSession().then(({ data }) => setState(s => (s === 'done' ? s : data.session ? 'ok' : 'bad')));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function save(e) {
    e.preventDefault();
    if (value.length < 6) { setError(t('passwordShort')); return; }
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.updateUser({ password: value });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setState('done');
    setTimeout(() => router.replace('/sub-portal/dashboard'), 1600);
  }

  return (
    <OutShell words={words} signIn>
      <h1 className="sb-title">{t('resetTitle')}</h1>
      {state === 'bad' && <><p className="sb-error" role="alert">{t('resetBad')}</p><p><Link className="sb-btn" href="/sub-portal/login">{t('backToSignIn')}</Link></p></>}
      {state === 'done' && <p className="sb-ok" role="status">{t('resetDone')}</p>}
      {state === 'ok' && (
        <form onSubmit={save} noValidate>
          <label htmlFor="newPassword">{t('newPassword')}</label>
          <PasswordInput id="newPassword" showLabel={t('showPassword')} hideLabel={t('hidePassword')} autoComplete="new-password" value={value} onChange={e => setValue(e.target.value)} />
          {error && <p className="sb-error" role="alert">{error}</p>}
          <div className="sb-actions"><button type="submit" className="sb-btn primary big" disabled={busy}>{busy ? t('saving') : t('setPassword')}</button></div>
        </form>
      )}
    </OutShell>
  );
}
