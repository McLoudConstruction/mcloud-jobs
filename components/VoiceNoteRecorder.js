'use client';
// Records a voice note for a job. Opened from the + button.
import { useEffect, useRef, useState } from 'react';
import PopupModal from './PopupModal';
import { saveVoiceNote } from '../lib/voiceNotes';

const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function VoiceNoteRecorder({ jobId, open, onClose }) {
  const [state, setState] = useState('idle'); // idle | recording | saving | unsaved | saved
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const recorder = useRef(null);
  const timer = useRef(null);
  const held = useRef(null); // a recording that has not saved yet
  const length = useRef(0);

  const release = () => {
    clearInterval(timer.current);
    recorder.current?.stream.getTracks().forEach(t => t.stop());
  };
  useEffect(() => release, []);

  async function save(blob) {
    setState('saving');
    setError('');
    try {
      await saveVoiceNote(jobId, blob, length.current);
      held.current = null;
      setState('saved');
    } catch (err) {
      held.current = blob;
      setError(`Not saved: ${err.message}`);
      setState('unsaved');
    }
  }

  async function start() {
    setError('');
    if (!navigator.mediaDevices || !window.MediaRecorder) { setError('This browser cannot record audio.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        release();
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        if (blob.size < 2000) { setError('That recording was too short.'); setState('idle'); return; }
        save(blob);
      };
      rec.start();
      recorder.current = rec;
      length.current = 0;
      setSeconds(0);
      setState('recording');
      timer.current = setInterval(() => { length.current += 1; setSeconds(length.current); }, 1000);
    } catch {
      setError('Could not use the microphone. Check your browser permissions.');
    }
  }

  const stop = () => { if (recorder.current?.state === 'recording') recorder.current.stop(); };
  // Closing while recording keeps what was said.
  const close = () => {
    if (state === 'saving' || state === 'unsaved') return;
    stop();
    setState('idle');
    setError('');
    onClose();
  };

  return (
    <PopupModal open={open} onClose={close} maxWidth={420}>
      <h3>Voice note</h3>
      {state === 'idle' && <button type="button" className="btn btn-primary" onClick={start}>● Start recording</button>}
      {state === 'recording' && <button type="button" className="btn btn-primary" onClick={stop}>■ Stop and save ({clock(seconds)})</button>}
      {state === 'saving' && <p>Saving…</p>}
      {state === 'saved' && (<><p>Saved. It plays from this job&apos;s estimate.</p><button type="button" className="btn" onClick={start}>Record another</button></>)}
      {state === 'unsaved' && (
        <div className="eb-actions">
          <button type="button" className="btn btn-primary" onClick={() => save(held.current)}>Try saving again</button>
          <button type="button" className="btn" onClick={() => { held.current = null; setError(''); setState('idle'); }}>Throw it away</button>
        </div>
      )}
      {error && <div className="error-text">{error}</div>}
    </PopupModal>
  );
}
