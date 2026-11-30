// Saves changes as they are made. Changes to the same record are merged, sent
// after a short pause, never two at once for one record, and kept for retry if
// a save fails.
export function createSaver({ persist, delay = 700, onState = () => {}, onSaved = () => {} }) {
  const records = new Map(); // key -> { pending, timer, running, error }

  function state() {
    const list = [...records.values()];
    const failed = list.find(r => r.error);
    if (failed) return { status: 'error', message: failed.error };
    if (list.some(r => r.pending || r.running)) return { status: 'saving', message: '' };
    return { status: 'saved', message: '' };
  }
  const report = () => onState(state());

  async function send(key) {
    const r = records.get(key);
    if (!r) return;
    clearTimeout(r.timer);
    r.timer = null;
    if (r.running) { await r.running; return send(key); }
    if (!r.pending) return;
    const patch = r.pending;
    r.pending = null;
    r.error = '';
    let ok = false;
    r.running = (async () => {
      try {
        await persist(key, patch);
        ok = true;
      } catch (err) {
        // Newer edits win over the ones that failed.
        r.pending = { ...patch, ...(r.pending || {}) };
        r.error = err?.message || 'Not saved';
      }
    })();
    report();
    await r.running;
    r.running = null;
    report();
    if (ok) await onSaved(key, patch);
  }

  return {
    queue(key, patch) {
      const r = records.get(key) || { pending: null, timer: null, running: null, error: '' };
      records.set(key, r);
      r.pending = { ...(r.pending || {}), ...patch };
      r.error = '';
      clearTimeout(r.timer);
      r.timer = setTimeout(() => send(key), delay);
      report();
    },
    // Waits until everything is saved or has failed.
    async flush() {
      for (let round = 0; round < 5; round += 1) {
        const busy = [...records.entries()].filter(([, r]) => (r.pending && !r.error) || r.running);
        if (!busy.length) break;
        await Promise.all(busy.map(([key]) => send(key)));
      }
      return state().status === 'saved';
    },
    retry() {
      for (const r of records.values()) r.error = '';
      return this.flush();
    },
    // Forget a record that has been deleted.
    drop(key) {
      const r = records.get(key);
      if (r) clearTimeout(r.timer);
      records.delete(key);
      report();
    },
    state,
  };
}
