'use client';
// Settings, My account: change password, and the two step verification that
// guards it. Changing the password always takes the current one. With two step
// on it also takes a fresh code.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { passwordIsRight } from '../lib/passwordCheck';
import { MAX_APPS, loadApps, enterCode, startSetup, codeError, backupCodes } from '../lib/twoStep';
import BackupCodes, { NewCodes } from './BackupCodes';
import PasswordInput from './PasswordInput';
import CodeInput from './CodeInput';

const MIN_LENGTH = 8;

export default function PasswordCard({ email, onSignOut }) {
  const [apps, setApps] = useState(null); // null = not known yet
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async () => {
    try { setApps(await loadApps(supabase)); setLoadError(''); }
    catch { setLoadError('Could not check two step verification. Reload the page to try again.'); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  return (
    <>
      <ChangePassword email={email} apps={apps} loadError={loadError} />
      <TwoStep email={email} apps={apps} loadError={loadError} reload={reload} />
      <div className="card">
        <h3>Sign out</h3>
        <button type="button" className="btn" onClick={onSignOut}>Sign out</button>
      </div>
    </>
  );
}

function ChangePassword({ email, apps, loadError }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const needsCode = !!apps?.length;

  async function submit(e) {
    e.preventDefault();
    setError('');
    setDone('');
    if (!current) { setError('Enter your current password.'); return; }
    if (next.length < MIN_LENGTH) { setError(`Use at least ${MIN_LENGTH} characters for the new password.`); return; }
    if (next !== again) { setError('The two new passwords do not match.'); return; }
    if (needsCode && code.length !== 6) { setError('Enter the 6 digit code from your authenticator app.'); return; }
    setBusy(true);
    try {
      try { await passwordIsRight(email, current); }
      catch (err) { throw new Error(err?.status === 400 ? 'Your current password is not right.' : 'Could not check your current password. Try again.'); }
      if (needsCode) await enterCode(supabase, apps, code);
      const { error: saveError } = await supabase.auth.updateUser({ password: next });
      if (saveError) throw saveError;
      const { error: othersError } = await supabase.auth.signOut({ scope: 'others' });
      setCurrent(''); setNext(''); setAgain(''); setCode('');
      setDone(othersError ? 'Password changed.' : 'Password changed. Your other devices have been signed out.');
    } catch (err) {
      setCode('');
      setError(err.message || 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Password</h3>
      <div className="form-group">
        <label htmlFor="currentPassword">Current password</label>
        <PasswordInput id="currentPassword" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} />
      </div>
      <div className="form-group">
        <label htmlFor="newPassword">New password</label>
        <PasswordInput id="newPassword" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
      </div>
      <div className="form-group">
        <label htmlFor="againPassword">Confirm new password</label>
        <PasswordInput id="againPassword" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} />
      </div>
      {needsCode && (
        <div className="form-group">
          <label htmlFor="passwordCode">Code from your authenticator app</label>
          <CodeInput id="passwordCode" value={code} onChange={setCode} />
        </div>
      )}
      {error && <div className="error-text" role="alert" style={{ marginBottom: 10 }}>{error}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 14 }}>
        <button type="submit" className="btn btn-primary" disabled={busy || !next || (!apps && !loadError)}>{busy ? 'Saving…' : 'Change password'}</button>
        {done && <span className="saved-flash" role="status">{done}</span>}
      </div>
    </form>
  );
}

function TwoStep({ email, apps, loadError, reload }) {
  const [codes, setCodes] = useState(null); // new backup codes, shown once
  const [version, setVersion] = useState(0); // recounts the codes
  const [setup, setSetup] = useState(null); // the app being added
  const [removing, setRemoving] = useState(null);
  const [code, setCode] = useState('');
  const [existing, setExisting] = useState(''); // code from an app already set up
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const on = !!apps?.length;

  function clear() { setSetup(null); setRemoving(null); setCode(''); setExisting(''); setError(''); }

  async function run(work) {
    setError(''); setDone(''); setBusy(true);
    try { await work(); }
    catch (err) { setError(err.message || 'That did not work. Try again.'); }
    finally { setBusy(false); }
  }

  // Adding a backup needs a code from the first app before a new one can start.
  const [asking, setAsking] = useState(false);
  const begin = () => run(async () => {
    if (on) await enterCode(supabase, apps, existing);
    setSetup(await startSetup(supabase, `${on ? 'Backup app' : 'Authenticator app'} ${new Date().toISOString().slice(0, 19)}`));
    setAsking(false); setExisting('');
  });

  const confirm = e => { e.preventDefault(); run(async () => {
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup.id, code });
    if (err) { setCode(''); throw new Error(codeError(err)); }
    clear();
    // The code just entered is what allows the first backup codes to be made.
    if (!on) {
      try { setCodes((await backupCodes(supabase, { action: 'generate' })).codes); }
      catch { setError('Two step verification is on, but the backup codes were not made. Use Make new codes below.'); }
    }
    await reload();
    setDone(on ? 'Backup app added.' : 'Two step verification is on.');
  }); };

  const cancel = () => run(async () => {
    if (setup) await supabase.auth.mfa.unenroll({ factorId: setup.id });
    clear(); setAsking(false);
  });

  const remove = e => { e.preventDefault(); run(async () => {
    await enterCode(supabase, apps, code);
    const { error: err } = await supabase.auth.mfa.unenroll({ factorId: removing.id });
    if (err) throw err;
    await supabase.auth.refreshSession();
    const last = apps.length === 1;
    clear();
    if (last) { setCodes(null); await backupCodes(supabase, { action: 'clear' }).catch(() => {}); }
    await reload();
    setDone(last ? 'Two step verification is off.' : 'App removed.');
  }); };

  return (
    <div className="card">
      <h3>Two step verification</h3>
      {loadError ? <div className="error-text">{loadError}</div> : !apps ? <div className="set-note">Checking…</div> : (
        <>
          <p className="set-note">
            {on
              ? 'On. Changing or resetting your password takes a code from your authenticator app.'
              : 'Off. Turn it on so that changing or resetting your password takes a code from an app on your phone, such as Google Authenticator, Microsoft Authenticator or your password manager.'}
          </p>
          {apps.map((app, i) => (
            <div key={app.id} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
              <span>{i === 0 ? 'Authenticator app' : 'Backup app'}, added {new Date(app.created_at).toLocaleDateString()}</span>
              {!setup && !asking && !removing && <button type="button" className="btn btn-sm" onClick={() => { clear(); setDone(''); setRemoving(app); }}>Remove</button>}
            </div>
          ))}

          {!setup && !asking && !removing && apps.length < MAX_APPS && (
            <button type="button" className={on ? 'btn' : 'btn btn-primary'} disabled={busy} onClick={() => { clear(); setDone(''); if (on) setAsking(true); else begin(); }}>
              {on ? 'Add a backup app' : 'Turn on two step verification'}
            </button>
          )}

          {asking && (
            <form className="set-sub" onSubmit={e => { e.preventDefault(); begin(); }}>
              <label htmlFor="existingCode">First, enter a code from the app you already use</label>
              <CodeInput id="existingCode" value={existing} onChange={setExisting} autoFocus />
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button type="submit" className="btn btn-primary" disabled={busy || existing.length !== 6}>Continue</button>
                <button type="button" className="btn" onClick={cancel} disabled={busy}>Cancel</button>
              </div>
            </form>
          )}

          {setup && (
            <form className="set-sub" onSubmit={confirm}>
              <h4>1. Add McLoud Jobs to your authenticator app</h4>
              <p className="set-note">Scan this with the app. On the phone you are using now, choose Open in authenticator app instead.</p>
              <img className="two-step-qr" src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} />
              <div style={{ margin: '10px 0' }}><a className="btn btn-sm" href={setup.uri}>Open in authenticator app</a></div>
              <p className="set-note">Or type this key into the app: <code className="two-step-key">{setup.secret}</code></p>
              <h4>2. Enter the code it shows</h4>
              <CodeInput id="setupCode" aria-label="Code from your authenticator app" value={code} onChange={setCode} />
              <p className="set-note">Your other signed in devices will be signed out.</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Confirm'}</button>
                <button type="button" className="btn" onClick={cancel} disabled={busy}>Cancel</button>
              </div>
            </form>
          )}

          {removing && (
            <form className="set-sub" onSubmit={remove}>
              <label htmlFor="removeCode">{apps.length === 1 ? 'Enter a code to turn two step verification off' : 'Enter a code from either app to remove this one'}</label>
              <CodeInput id="removeCode" value={code} onChange={setCode} autoFocus />
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>{apps.length === 1 ? 'Turn off' : 'Remove'}</button>
                <button type="button" className="btn" onClick={clear} disabled={busy}>Cancel</button>
              </div>
            </form>
          )}

          {on && apps.length < MAX_APPS && !setup && <p className="set-note">Add a backup app on a second device so a lost phone does not lock your password.</p>}
          {error && <div className="error-text" role="alert" style={{ marginTop: 10 }}>{error}</div>}
          {done && <div className="saved-flash" role="status" style={{ marginTop: 10 }}>{done}</div>}
          {codes && <NewCodes codes={codes} onSaved={() => { setCodes(null); setVersion(v => v + 1); }} />}
          {on && !codes && !setup && (
            <BackupCodes
              apps={apps} email={email} version={version}
              onCodes={setCodes}
              onTurnedOff={async () => { await reload(); setDone('Two step verification is off. Set it up again on your new phone.'); }}
            />
          )}
        </>
      )}
    </div>
  );
}
