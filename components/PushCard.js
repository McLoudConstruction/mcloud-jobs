'use client';
import { usePush } from '../lib/usePush';

const NOTES = {
  unconfigured: 'Not set up yet. The VAPID keys need to be added in Vercel, then redeployed.',
  install: 'On iPhone or iPad, tap Share, then Add to Home Screen. Open McLoud Jobs from that icon and come back here.',
  unsupported: 'This browser does not support notifications.',
  blocked: 'Notifications are blocked. Allow them for McLoud Jobs in your browser or phone settings, then reload.',
  off: 'Get an alert on this device when something needs the office.',
  on: 'Notifications are on for this device.',
};

export default function PushCard({ token }) {
  const { state, busy, error, tested, enable, disable, test } = usePush(token);
  if (state === 'loading') return null;
  return (
    <div className="card">
      <h3>Notifications on this device</h3>
      <p style={{ marginTop: 0 }}>{NOTES[state]}</p>
      {state === 'off' && <button type="button" className="btn btn-primary" onClick={enable} disabled={busy}>{busy ? 'Turning on…' : 'Turn on notifications'}</button>}
      {state === 'on' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn" onClick={test} disabled={busy}>Send a test</button>
          <button type="button" className="btn" onClick={disable} disabled={busy}>Turn off</button>
          {tested && <span className="saved-flash">Test sent.</span>}
        </div>
      )}
      {error && <div className="error-text" role="alert" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
