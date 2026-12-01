'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabaseClient';
import { askConfirm, askText } from '../lib/dialogs';
import { greetName } from '../lib/names';

// Staff-only "get a link to send" button. Creates (or reuses)
// a no-login share link for one proposal or one photo folder, then shows a
// small sheet with the actions that matter on a phone: the native share
// sheet, email or copy. On a phone it also offers "Text this link", which
// opens the phone's own messaging app.
// The sheet is a second tap on purpose — phones only allow the share sheet
// to open straight from a tap, not after a network request finishes.
//
// Props: kind ('proposal' | 'photo_folder'), jobId, proposalId?, folder?,
// customerName?, projectAddress?, label?, className?
export default function ShareLinkButton({ kind, jobId, proposalId, folder, customerName, clientFirstName, projectAddress, label, className = 'btn btn-sm', open: controlledOpen, onClose }) {
  const [isStaff, setIsStaff] = useState(false);
  const [openState, setOpenState] = useState(false);
  // Controlled use: a parent menu opens the sheet and no button is drawn.
  const controlled = controlledOpen !== undefined;
  const open = controlled ? !!controlledOpen : openState;
  const setOpen = value => { if (controlled) { if (!value) onClose?.(); } else setOpenState(value); };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [link, setLink] = useState(null); // { url, expiresAt }
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    supabase.auth.getSession().then(({ data }) => setIsStaff(data.session?.user?.app_metadata?.role === 'admin'));
  }, []);

  // A different folder/proposal is a different link.
  useEffect(() => { setLink(null); setError(''); }, [kind, jobId, proposalId, folder]);

  // When a parent opens the sheet, fetch the link. Hooks stay above the early
  // return below so staff and non-staff render the same number of hooks.
  useEffect(() => { if (controlled && controlledOpen && isStaff) loadLink(); }, [controlled, controlledOpen, isStaff]); // eslint-disable-line react-hooks/exhaustive-deps, no-use-before-define

  if (!isStaff) return null;

  async function call(extra = {}) {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/share-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ kind, jobId, proposalId: proposalId || null, folder: folder || null, ...extra }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Something went wrong.');
    return body;
  }

  async function openSheet() {
    setOpen(true);
    await loadLink();
  }

  async function loadLink() {
    setError('');
    setCopied(false);
    if (link) return;
    setBusy(true);
    try { setLink(await call()); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function renew() {
    setBusy(true); setError(''); setCopied(false);
    try { setLink(await call({ renew: true })); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function turnOff() {
    if (!(await askConfirm('Turn this link off? Anyone who has it will no longer be able to open it.'))) return;
    setBusy(true); setError('');
    try { await call({ revoke: true }); setLink(null); setOpen(false); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  const who = greetName(clientFirstName, customerName, '');
  const greeting = who ? `Hi ${who}, ` : '';
  const message = kind === 'proposal'
    ? `${greeting}here's your estimate from McLoud Construction:`
    : `${greeting}here are the latest photos${folder ? ` (${folder})` : ''}${projectAddress ? ` from your project at ${projectAddress}` : ''}:`;
  const title = kind === 'proposal' ? 'Your estimate from McLoud Construction' : 'Project photos from McLoud Construction';

  async function nativeShare() {
    try { await navigator.share({ title, text: message, url: link.url }); } catch { /* cancelled */ }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${message} ${link.url}`);
      setCopied(true);
    } catch {
      (await askText('Copy this link:', link.url));
    }
  }
  const agent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIos = /iPhone|iPad|iPod/i.test(agent);
  const isPhone = /iPhone|iPod|Android.+Mobile|Windows Phone/i.test(agent);
  const smsHref = link ? `sms:${isIos ? '&' : '?'}body=${encodeURIComponent(`${message} ${link.url}`)}` : '#';
  const emailHref = link ? `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${message}\n\n${link.url}`)}` : '#';
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const expires = link?.expiresAt ? new Date(link.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';

  const sheet = open && mounted ? createPortal(
    <div
      onClick={() => setOpen(false)}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ background: 'var(--panel, #fff)', color: 'var(--ink, #1C1B19)', width: '100%', maxWidth: 460, maxHeight: '90vh', overflowY: 'auto', borderRadius: 14, padding: 18, boxShadow: '0 10px 40px rgba(0,0,0,0.3)' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h3 style={{ margin: 0, color: 'var(--heading)' }}>{kind === 'proposal' ? 'Share estimate link' : `Share ${folder}`}</h3>
          <button className="btn btn-sm" type="button" onClick={() => setOpen(false)} aria-label="Close">×</button>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '0 0 14px' }}>
          {kind === 'proposal'
            ? 'No login needed — they can view and download the estimate.'
            : 'No login needed — always shows what is currently in this folder.'}
        </p>

        {busy && <div style={{ fontSize: 13 }}>Working…</div>}
        {error && <div style={{ fontSize: 12.5, color: '#a13f3f', marginBottom: 10 }}>{error}</div>}

        {link && !busy && (
          <>
            <input readOnly value={link.url} onFocus={e => e.target.select()} style={{ width: '100%', fontSize: 12.5, marginBottom: 12 }} />
            <div style={{ display: 'grid', gap: 8 }}>
              {canNativeShare && <button className="btn btn-primary" type="button" onClick={nativeShare}>Share…</button>}
              {isPhone && <a className={canNativeShare ? 'btn' : 'btn btn-primary'} href={smsHref} style={{ textAlign: 'center' }}>Text this link</a>}
              <a className={canNativeShare || isPhone ? 'btn' : 'btn btn-primary'} href={emailHref} style={{ textAlign: 'center' }}>Email</a>
              <button className="btn" type="button" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 12, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span>Expires {expires}</span>
              <span>
                <button type="button" onClick={renew} style={linkBtn}>New link</button>
                {' · '}
                <button type="button" onClick={turnOff} style={{ ...linkBtn, color: '#a13f3f' }}>Turn off</button>
              </span>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <>
      {!controlled && <button className={className} type="button" onClick={openSheet}>{label || 'Share Link'}</button>}
      {sheet}
    </>
  );
}

const linkBtn = { background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ink-soft)', textDecoration: 'underline', fontSize: 11.5, fontFamily: 'inherit' };
