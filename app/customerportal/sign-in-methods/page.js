'use client';
// Help > Sign-in methods: see, add, and remove passkeys. The email link is always there.
import { useEffect, useState, useCallback } from 'react';
import { usePortalAuth } from '../../../lib/usePortalAuth';
import usePortalJobs, { SELECTED_KEY } from '../../../lib/usePortalJobs';
import { passkeysSupported, addPasskey, myPasskeys, removePasskey } from '../../../lib/passkeyClient';
import { fmtPunchDate } from '../../../lib/punch';
import PortalShell from '../../../components/portal/PortalShell';
import LoadingScreen from '../../../components/LoadingScreen';

export default function SignInMethods() {
  const { session, loading } = usePortalAuth();
  const { jobs } = usePortalJobs(session);
  const [keys, setKeys] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const load = useCallback(() => myPasskeys().then(setKeys), []);
  useEffect(() => { if (session) { load(); setOk(passkeysSupported()); } }, [session, load]);

  if (loading || !session) return <LoadingScreen />;
  let saved = null; try { saved = window.localStorage.getItem(SELECTED_KEY); } catch { /* private browsing */ }
  const job = jobs.find(j => j.job_id === saved) || jobs[0];

  async function add() { setBusy(true); setMsg(''); try { await addPasskey(); setMsg('Added.'); await load(); } catch { setMsg('That did not go through. Your email link still works.'); } setBusy(false); }
  async function remove(id) { await removePasskey(id); setMsg('Removed.'); load(); }

  return (
    <PortalShell jobs={jobs} job={job} hideTabs>
      <p className="pt-kicker">{job ? <a className="cx-link" href={`/customerportal/${job.slug}`}>Back to now</a> : 'Account'}</p>
      <h1 className="pt-headline">Sign-in methods</h1>
      <ul className="pt-sel-list">
        <li className="pt-sel-row"><span className="pt-sel-title">Email link</span><span className="pt-sel-sub">Always available. It is also how you get back in if you lose a device.</span></li>
        {(keys || []).map(k => (
          <li key={k.id} className="pt-sel-row">
            <span className="pt-sel-title">{k.device_name || 'Passkey'}</span>
            <span className="pt-sel-sub">Added {fmtPunchDate(k.created_at)}{k.last_used_at ? `, last used ${fmtPunchDate(k.last_used_at)}` : ''}</span>
            <button type="button" className="cx-link pt-sel-tag" onClick={() => remove(k.id)} aria-label={`Remove ${k.device_name || 'passkey'}`}>Remove</button>
          </li>
        ))}
      </ul>
      {ok ? <p><button type="button" className="pt-go" onClick={add} disabled={busy}>{busy ? 'Setting up…' : 'Add Face ID or fingerprint on this device'}</button></p> : <p className="pt-quiet">This browser cannot use Face ID or fingerprint. The email link works everywhere.</p>}
      {msg && <p role="status" className="pt-quiet">{msg}</p>}
      <p className="pt-quiet">Lost your phone? Use the email link, then remove the old device here. Locked out of your email? Call the office and we will help.</p>
    </PortalShell>
  );
}
