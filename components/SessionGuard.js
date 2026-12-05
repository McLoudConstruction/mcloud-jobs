'use client';
// Signs staff out after 12 hours without use, and on a phone covers the app
// after 5 minutes away until Face ID or the password opens it. The page stays
// mounted underneath, so nothing half typed is lost. Customer and subcontractor
// sign ins are left alone.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabaseClient';
import { useStaffAuth } from '../lib/staffAuthContext';
import { BLOCK_M_PATH, BLOCK_M_BOX, WORDMARK } from '../lib/brand/tokens';
import { judge, sessionSignedAt, isPhone } from '../lib/sessionGuard';
import { deviceUnlockAvailable, hasDeviceUnlock, setUpDeviceUnlock, unlockWithDevice } from '../lib/deviceUnlock';

const KEY = 'mc-guard';
let memory = null;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return memory; } };
const write = record => {
  memory = record;
  try { if (record) localStorage.setItem(KEY, JSON.stringify(record)); else localStorage.removeItem(KEY); } catch { /* kept in memory */ }
};
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Checks a password without touching the session the app is running on.
async function passwordIsRight(email, password) {
  const check = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'mc-unlock-check' } });
  const { error } = await check.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await check.auth.signOut({ scope: 'local' }).catch(() => {});
}

// This device only: the 12 hour rule on a phone must not sign out the computer.
async function signOutHere(reason) {
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* cleared below */ }
  try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch { /* nothing stored */ }
  write(null);
  window.location.replace(reason ? `/login?reason=${reason}` : '/login');
}

export default function SessionGuard({ children }) {
  const { session, role } = useStaffAuth();
  const [state, setState] = useState('ok'); // ok | lock | signout
  const leaving = useRef(false);
  // Asked once: some browsers answer wrongly while a page is closing.
  const phone = useRef(null);
  const uid = session?.user?.id || null;
  const token = session?.access_token || '';

  // Judges the time gap first, and only then counts this moment as use.
  const check = useCallback((used) => {
    if (!uid || leaving.current) return;
    const record = read();
    // Once a staff record exists, a failed role lookup must not lift the rules.
    if (!role && record?.uid !== uid) return;
    const now = Date.now();
    if (phone.current === null) phone.current = isPhone(window);
    const result = judge({ now, record, uid, signedAt: sessionSignedAt(token), phone: phone.current });
    if (result.action === 'signout') {
      leaving.current = true;
      setState('signout');
      signOutHere('idle');
      return;
    }
    const next = used && result.action === 'ok' ? { ...result.record, at: now } : result.record;
    if (!record || next.at - record.at > 5000 || next.locked !== record.locked || next.uid !== record.uid) write(next);
    setState(result.action);
  }, [uid, role, token]);

  useBrowserLayoutEffect(() => {
    if (!uid) { if (!leaving.current) setState('ok'); return; }
    check(false);
    const use = () => check(true);
    const look = () => check(false);
    // Leaving the app starts the 5 minutes; coming back is judged before anything else.
    const visibility = () => check(document.visibilityState === 'hidden');
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
    events.forEach(e => window.addEventListener(e, use, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pageshow', look);
    window.addEventListener('focus', look);
    window.addEventListener('storage', look);
    const timer = setInterval(look, 15000);
    return () => {
      events.forEach(e => window.removeEventListener(e, use, { capture: true }));
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pageshow', look);
      window.removeEventListener('focus', look);
      window.removeEventListener('storage', look);
      clearInterval(timer);
    };
  }, [uid, check]);

  useBrowserLayoutEffect(() => {
    if (state === 'ok') return;
    document.documentElement.setAttribute('data-app-locked', '');
    return () => document.documentElement.removeAttribute('data-app-locked');
  }, [state]);

  function open() {
    write({ uid, at: Date.now(), locked: false });
    setState('ok');
  }

  return (
    <>
      {children}
      {state === 'lock' && session && <LockScreen uid={uid} email={session.user.email} onOpen={open} onSignOut={() => { leaving.current = true; setState('signout'); signOutHere(); }} />}
    </>
  );
}

function LockScreen({ uid, email, onOpen, onSignOut }) {
  const dialog = useRef(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState(false);
  const [saved, setSaved] = useState(() => hasDeviceUnlock(uid));

  // A modal dialog sits above anything else already open, including other dialogs.
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const show = () => { if (node.isConnected && !node.open) node.showModal(); };
    document.activeElement?.blur?.();
    show();
    node.addEventListener('close', show);
    return () => { node.removeEventListener('close', show); node.close(); };
  }, []);

  async function withDevice() {
    setError('');
    try { await unlockWithDevice(uid); onOpen(); } catch { setError('That did not go through. Try again or use your password.'); }
  }

  async function withPassword(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await passwordIsRight(email, password);
      if (!saved && await deviceUnlockAvailable()) setOffer(true);
      else onOpen();
    } catch (err) {
      setError(err?.status === 400 ? 'That password is not right.' : 'Could not check the password. Check your signal and try again.');
    }
    setBusy(false);
  }

  async function turnOn() {
    setError('');
    try { await setUpDeviceUnlock(uid, email); setSaved(true); onOpen(); } catch { setError('Face ID was not turned on. You can try again or skip it.'); }
  }

  return createPortal(
    <dialog ref={dialog} className="app-lock" aria-label="McLoud Jobs is locked" onCancel={e => e.preventDefault()}>
      <div className="app-lock-card">
        <img src={WORDMARK.src} alt={WORDMARK.alt} width={WORDMARK.width} height={WORDMARK.height} />
        {offer ? (
          <>
            <p>Use Face ID or your fingerprint to unlock next time?</p>
            <button type="button" className="app-lock-main" onClick={turnOn}>Turn it on</button>
            <button type="button" className="app-lock-quiet" onClick={onOpen}>Not now</button>
          </>
        ) : (
          <>
            <p>Locked. Signed in as {email}</p>
            {saved && <button type="button" className="app-lock-main" onClick={withDevice}>Unlock with Face ID or fingerprint</button>}
            <form onSubmit={withPassword}>
              <label htmlFor="app-lock-password">Password</label>
              <input id="app-lock-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
              <button type="submit" className={saved ? 'app-lock-second' : 'app-lock-main'} disabled={busy}>{busy ? 'Checking…' : 'Unlock'}</button>
            </form>
            <button type="button" className="app-lock-quiet" onClick={onSignOut}>Sign out</button>
          </>
        )}
        {error && <div className="app-lock-error" role="alert">{error}</div>}
        <svg className="login-mark" viewBox={`0 0 ${BLOCK_M_BOX.width} ${BLOCK_M_BOX.height}`} aria-hidden="true"><path d={BLOCK_M_PATH} fill="currentColor" /></svg>
      </div>
    </dialog>,
    document.body,
  );
}
