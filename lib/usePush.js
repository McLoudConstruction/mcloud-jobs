'use client';
import { useEffect, useState } from 'react';
import { pushState, enablePush, disablePush, testPush } from './pushClient';

export function usePush(token) {
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tested, setTested] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    let live = true;
    pushState(token).then(s => live && setState(s)).catch(e => { if (live) { setState('off'); setError(e.message); } });
    return () => { live = false; };
  }, [token]);

  async function run(action) {
    setBusy(true);
    setError('');
    setTested(false);
    try {
      await action();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  return {
    state, busy, error, tested,
    enable: () => run(async () => setState(await enablePush(token))),
    disable: () => run(async () => setState(await disablePush(token))),
    test: () => run(async () => { await testPush(token); setTested(true); }),
  };
}
