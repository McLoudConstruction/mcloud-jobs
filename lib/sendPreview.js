'use client';
// Shows the email before a one tap send, when that is switched on.
//   const ok = await reviewBeforeSend({ to, subject, html });
//   ok === null  switched off, carry on as before
//   ok === false cancelled, send nothing and change nothing
import { supabase } from './supabaseClient';
import { previewEmail } from './dialogs';
import { authedFetch } from './aiFetch';

export async function sendPreviewOn() {
  // Before migration 196 the column is missing and this reads as off.
  const { data } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle();
  return !!data?.feature_send_preview;
}

export async function reviewBeforeSend({ jobId, ...email }) {
  if (!(await sendPreviewOn())) return null;
  // Ask the server for the finished message, with logo, signature and job tag.
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await authedFetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: true, to: email.to, subject: email.subject, html: email.html, text: email.text, jobId, sentBy: session?.user?.email || null }),
    });
    const body = await res.json();
    if (res.ok && body.preview) email = { ...email, ...body.preview };
  } catch {
    // The unfinished message is still worth checking.
  }
  return previewEmail(email);
}
