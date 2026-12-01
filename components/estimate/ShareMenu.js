'use client';
// Staff only: one share icon in the estimate header that holds every way to get
// the estimate out: PDF, print, a link. Replaces separate Download PDF and
// Share Link buttons.
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { notify } from '../../lib/dialogs';
import ShareLinkButton from '../ShareLinkButton';
import { downloadEstimatePdf, estimatePdfFile, canSharePdf } from './pdfActions';

const Icon = ({ d }) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const icons = {
  share: <><path d="M12 15V3" /><path d="M8 7l4-4 4 4" /><path d="M5 11v8a2 2 0 002 2h10a2 2 0 002-2v-8" /></>,
  download: <><path d="M12 3v12" /><path d="M8 11l4 4 4-4" /><path d="M5 21h14" /></>,
  file: <><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5" /></>,
  print: <><path d="M7 9V3h10v6" /><path d="M7 17H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2" /><path d="M7 14h10v7H7z" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 012-2h10" /></>,
  link: <><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" /></>,
};

export default function ShareMenu({ doc, job, jobId, proposalId, onDownload }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);

  useEffect(() => { setCanShareFile(canSharePdf()); }, []);

  useEffect(() => {
    if (!open) return undefined;
    const items = () => [...root.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    items()[0]?.focus();
    const away = e => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
    const keys = e => {
      if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const list = items();
      const at = list.indexOf(document.activeElement);
      list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', keys);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', keys); };
  }, [open]);

  async function run(name, task) {
    setBusy(name);
    try { await task(); } catch (err) { if (err?.name !== 'AbortError') notify(err.message || 'That did not work. Please try again.'); } finally { setBusy(''); setOpen(false); }
  }

  const download = () => run('download', async () => { onDownload?.(); await downloadEstimatePdf(doc); });
  const sharePdf = () => run('share', async () => {
    const file = await estimatePdfFile(doc);
    await navigator.share({ files: [file], title: doc.title });
  });
  const print = () => { setOpen(false); setTimeout(() => window.print(), 50); };
  const copyLink = () => run('copy', async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/share-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ kind: 'proposal', jobId, proposalId: proposalId || null }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'The link could not be made.');
    await navigator.clipboard.writeText(body.url);
    notify('Link copied.');
  });

  const item = (name, label, icon, onClick, hint) => (
    <button type="button" role="menuitem" className="cx-menu-item" onClick={onClick} disabled={!!busy}>
      <Icon d={icons[icon]} />
      <span>{busy === name ? 'Working…' : label}{hint && <small>{hint}</small>}</span>
    </button>
  );

  return (
    <div className="cx-menu" ref={root}>
      <button ref={trigger} type="button" className="cx-iconbtn" aria-label="Share and download" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <Icon d={icons.share} />
      </button>
      {open && (
        <div className="cx-menu-list" role="menu" aria-label="Share and download">
          {item('download', 'Download PDF', 'download', download)}
          {canShareFile && item('share', 'Share PDF…', 'file', sharePdf, 'Mail, Messages, Files')}
          {item('print', 'Print', 'print', print, 'Or save as PDF')}
          <div className="cx-menu-rule" role="separator" />
          {item('copy', 'Copy link', 'copy', copyLink, 'No login needed')}
          {item('link', 'Share link…', 'link', () => { setOpen(false); setSheet(true); }, 'Email, text, turn off')}
        </div>
      )}
      <ShareLinkButton kind="proposal" jobId={jobId} proposalId={proposalId || undefined} customerName={job.customer_contact || job.customer_name} clientFirstName={job.client_first_name} open={sheet} onClose={() => setSheet(false)} />
    </div>
  );
}
