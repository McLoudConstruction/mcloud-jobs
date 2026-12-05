'use client';
// The backup codes part of the two step card: how many are left, making new
// ones, and using one when the phone is gone.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { enterCode, backupCodes } from '../lib/twoStep';
import CodeInput from './CodeInput';
import BackupCodeInput from './BackupCodeInput';
import PasswordInput from './PasswordInput';

// Shown once, right after they are made. Only a hash of each is kept.
export function NewCodes({ codes, onSaved }) {
  const [copied, setCopied] = useState(false);
  const text = `McLoud Jobs backup codes. Each works once.\n\n${codes.join('\n')}\n`;
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  }
  return (
    <div className="set-sub">
      <h4>Save your backup codes now</h4>
      <p className="set-note">They are shown only this once. Put them in your password manager or print them, and keep them out of your email. Each works once.</p>
      <ul className="backup-codes">{codes.map(c => <li key={c}>{c}</li>)}</ul>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <a className="btn" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download="mcloud-jobs-backup-codes.txt">Download</a>
        <button type="button" className="btn btn-primary" onClick={onSaved}>I have saved them</button>
      </div>
    </div>
  );
}

export default function BackupCodes({ apps, email, onCodes, onTurnedOff, version }) {
  const [remaining, setRemaining] = useState(null);
  const [mode, setMode] = useState(null); // null | 'new' | 'use'
  const [appCode, setAppCode] = useState('');
  const [backup, setBackup] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const count = useCallback(async () => {
    try { setRemaining((await backupCodes(supabase, { action: 'status' })).remaining); } catch { setRemaining(null); }
  }, []);
  useEffect(() => { count(); }, [count, version]);

  function open(next) { setMode(next); setAppCode(''); setBackup(''); setPassword(''); setError(''); }

  async function run(e, work) {
    e.preventDefault();
    setError(''); setBusy(true);
    try { await work(); }
    catch (err) { setAppCode(''); setError(err.message || 'That did not work. Try again.'); }
    finally { setBusy(false); }
  }

  const make = e => run(e, async () => {
    await enterCode(supabase, apps, appCode);
    const { codes } = await backupCodes(supabase, { action: 'generate' });
    open(null);
    onCodes(codes);
  });

  const use = e => run(e, async () => {
    await backupCodes(supabase, { action: 'use', code: backup, password });
    // Supabase may end the session when the app is removed; sign in again then.
    const { error: sessionError } = await supabase.auth.refreshSession();
    if (sessionError) { await supabase.auth.signOut({ scope: 'local' }); window.location.replace('/login'); return; }
    open(null);
    await onTurnedOff();
  });

  return (
    <div className="set-sub">
      <h4>Backup codes</h4>
      <p className="set-note">
        {remaining === null ? 'For the day your phone is not available.' : remaining === 0
          ? 'You have no backup codes. Make some, so a lost phone does not lock your password.'
          : `${remaining} unused backup code${remaining === 1 ? '' : 's'}. Making new ones cancels the old ones.`}
      </p>
      {!mode && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => open('new')}>Make new codes</button>
          <button type="button" className="btn" onClick={() => open('use')}>Lost your phone?</button>
        </div>
      )}
      {mode === 'new' && (
        <form onSubmit={make}>
          <label htmlFor="newCodesCode">Enter a code from your authenticator app</label>
          <CodeInput id="newCodesCode" value={appCode} onChange={setAppCode} autoFocus />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="submit" className="btn btn-primary" disabled={busy || appCode.length !== 6}>{busy ? 'Working…' : 'Make new codes'}</button>
            <button type="button" className="btn" onClick={() => open(null)} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}
      {mode === 'use' && (
        <form onSubmit={use}>
          <p className="set-note">A backup code and your password turn two step verification off for {email}. Then set it up again on your new phone.</p>
          <label htmlFor="usePassword">Current password</label>
          <PasswordInput id="usePassword" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
          <label htmlFor="useBackup">Backup code</label>
          <BackupCodeInput id="useBackup" value={backup} onChange={setBackup} />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="submit" className="btn btn-primary" disabled={busy || !password || !backup}>{busy ? 'Working…' : 'Turn two step off'}</button>
            <button type="button" className="btn" onClick={() => open(null)} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}
      {error && <div className="error-text" role="alert" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  );
}
