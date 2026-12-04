'use client';
// The recordings on a job, for playback. Shows nothing when there are none.
import { useCallback, useEffect, useState } from 'react';
import { loadVoiceNotes, deleteVoiceNote, transcribeVoiceNote, VOICE_SAVED } from '../lib/voiceNotes';
import { askConfirm } from '../lib/dialogs';

const when = v => new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function VoiceNotes({ jobId, onUseText }) {
  const [notes, setNotes] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => loadVoiceNotes(jobId).then(setNotes), [jobId]);
  useEffect(() => {
    load();
    window.addEventListener(VOICE_SAVED, load);
    return () => window.removeEventListener(VOICE_SAVED, load);
  }, [load]);

  const attempt = async (id, fn) => {
    setBusy(id);
    setError('');
    try { await fn(); } catch (err) { setError(err.message); }
    setBusy('');
  };

  if (!notes?.length) return null;
  return (
    <div className="card">
      <h3>Voice notes</h3>
      {notes.map(n => (
        <div key={n.id} className="voice-note">
          <div className="eb-sub">{when(n.created_at)}</div>
          {n.url ? <audio controls preload="none" src={n.url} /> : <div className="error-text">The file could not be loaded.</div>}
          <div className="eb-actions">
            {onUseText && <button type="button" className="scope-line-link" disabled={!!busy} onClick={() => attempt(n.id, async () => onUseText(await transcribeVoiceNote(n)))}>{busy === n.id ? 'Working…' : 'Use in Write with AI'}</button>}
            <button type="button" className="scope-line-link" disabled={!!busy} onClick={() => attempt(n.id, async () => {
              if (!(await askConfirm('Delete this voice note?'))) return;
              await deleteVoiceNote(n);
              await load();
            })}>Delete</button>
          </div>
        </div>
      ))}
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}
