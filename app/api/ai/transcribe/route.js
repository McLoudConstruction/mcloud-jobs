import { guardAI, transcribeAudio, failure } from '../../../../lib/aiClient';

// Step 1 of voice-to-scope: turns a recorded walkthrough into plain text.
// Always uses OpenAI's Whisper endpoint (Anthropic's models don't take audio
// input) — see lib/aiClient.js's transcribeAudio(). The transcript is
// returned to the browser, which can drop it into Write with AI;
// for a saved voice note it is also kept on the note.

const MAX_BYTES = 25 * 1024 * 1024; // Whisper's own limit

export async function POST(request) {
  const gate = await guardAI(request, 'transcribe');
  if (gate.error) return Response.json({ error: gate.error }, { status: gate.status });
  try {
    // Either a recording sent with the request, or a saved voice note by id
    // (read from storage, so long notes are not limited by the upload size).
    let file;
    let noteId = null;
    if ((request.headers.get('content-type') || '').includes('application/json')) {
      noteId = (await request.json()).noteId;
      const { data: note } = await gate.admin.from('job_voice_notes').select('storage_path').eq('id', noteId).maybeSingle();
      if (!note) return Response.json({ error: 'That voice note was not found.' }, { status: 404 });
      const { data: blob, error } = await gate.admin.storage.from('voice-notes').download(note.storage_path);
      if (error) return Response.json({ error: 'The recording could not be read.' }, { status: 500 });
      file = new File([blob], note.storage_path.split('/').pop(), { type: blob.type });
    } else {
      file = (await request.formData()).get('audio');
    }
    if (!file || typeof file === 'string') return Response.json({ error: 'No recording received.' }, { status: 400 });
    if (file.size > MAX_BYTES) return Response.json({ error: 'That recording is too long — try a shorter walkthrough.' }, { status: 400 });
    const buffer = Buffer.from(await file.arrayBuffer());
    const text = await transcribeAudio({ buffer, filename: file.name || 'recording.webm', mimeType: file.type, config: gate.config });
    await gate.admin.from('ai_generations').insert({ staff_id: gate.staffId, feature: 'transcribe', model: 'whisper-1', ok: true });
    if (noteId) await gate.admin.from('job_voice_notes').update({ transcript: text }).eq('id', noteId);
    return Response.json({ transcript: text });
  } catch (err) {
    return failure(err, 'Could not transcribe that recording.');
  }
}
