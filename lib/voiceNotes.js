'use client';
// Voice notes: saved as recorded, played back on the estimate.
import { supabase } from './supabaseClient';
import { authedFetch } from './aiFetch';

const BUCKET = 'voice-notes';
export const VOICE_SAVED = 'voice-note-saved';

export async function saveVoiceNote(jobId, blob, seconds) {
  const type = String(blob.type || 'audio/webm').split(';')[0];
  const ext = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
  const path = `${jobId}/${Date.now()}.${ext}`;
  const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: type });
  if (up.error) throw up.error;
  const { error } = await supabase.from('job_voice_notes').insert({ job_id: jobId, storage_path: path, duration_seconds: seconds });
  if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
  window.dispatchEvent(new Event(VOICE_SAVED));
}

// null until migration 221 has been run.
export async function loadVoiceNotes(jobId) {
  const { data, error } = await supabase.from('job_voice_notes').select('*').eq('job_id', jobId).order('created_at', { ascending: false });
  if (error) return null;
  if (!data.length) return [];
  const signed = await supabase.storage.from(BUCKET).createSignedUrls(data.map(n => n.storage_path), 6 * 60 * 60);
  return data.map((n, i) => ({ ...n, url: signed.data?.[i]?.signedUrl || null }));
}

export async function deleteVoiceNote(note) {
  const { error } = await supabase.from('job_voice_notes').delete().eq('id', note.id);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([note.storage_path]);
}

// The words in a saved note, remembered after the first time.
export async function transcribeVoiceNote(note) {
  if (note.transcript) return note.transcript;
  const res = await authedFetch('/api/ai/transcribe', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ noteId: note.id }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || 'Transcription failed.');
  return body.transcript;
}
