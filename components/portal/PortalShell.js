'use client';
// The customer portal frame: header (block M, project switcher, Help) and five
// labeled tabs. Phone gets a bottom tab bar, desktop a top bar. Never a sidebar.
// Tabs not rebuilt yet open their current page; the project is carried along.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import '../estimate/estimate.css';
import './portal.css';
import { supabase } from '../../lib/supabaseClient';
import { BLOCK_M_PATH, BLOCK_M_BOX } from '../../lib/brand/tokens';
import { OFFICE_PHONE, OFFICE_TEL } from '../../lib/portalCopy';
import { SELECTED_KEY } from '../../lib/usePortalJobs';
import { NowIcon, StoryIcon, SelectionsIcon, MoneyIcon, MessagesIcon } from './icons';

export function portalTabs(slug) {
  return [
    { key: 'now', label: 'Now', href: `/customerportal/${slug}`, Icon: NowIcon },
    { key: 'story', label: 'Story', href: `/customerportal/${slug}/story`, Icon: StoryIcon },
    { key: 'selections', label: 'Selections', href: `/customerportal/${slug}/selections`, Icon: SelectionsIcon },
    { key: 'money', label: 'Money', href: `/customerportal/${slug}/money`, Icon: MoneyIcon },
    { key: 'messages', label: 'Messages', href: `/customerportal/${slug}/messages`, Icon: MessagesIcon },
  ];
}

export default function PortalShell({ jobs = [], job, active = 'now', badges = {}, hideTabs = false, children }) {
  const router = useRouter();
  const [helpOpen, setHelpOpen] = useState(false);
  const help = useRef(null);
  const tabs = job ? portalTabs(job.slug) : [];

  // Remembers the chosen project for pages that are not under its address.
  useEffect(() => { if (job?.job_id) { try { window.localStorage.setItem(SELECTED_KEY, job.job_id); } catch { /* private browsing */ } } }, [job?.job_id]);

  useEffect(() => {
    if (!helpOpen) return undefined;
    const away = e => { if (help.current && !help.current.contains(e.target)) setHelpOpen(false); };
    const esc = e => { if (e.key === 'Escape') setHelpOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [helpOpen]);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace('/customerportal');
  }

  const label = j => `${j.project_name}${j.address ? ` · ${j.address.split(',')[0]}` : ''}`;
  const tabLink = t => (
    <a key={t.key} href={t.href} aria-current={active === t.key ? 'page' : undefined} className="pt-tab">
      <t.Icon />
      <span>{t.label}</span>
      {badges[t.key] ? <span className="pt-dot" aria-label={`${badges[t.key]} waiting`} /> : null}
    </a>
  );

  return (
    <div className="cx cx-portal">
      <a className="cx-sr" href="#portal-main">Skip to content</a>
      <header className="pt-head">
        <div className="pt-head-row" ref={help} style={{ position: 'relative' }}>
          <svg className="pt-mark" viewBox={`0 0 ${BLOCK_M_BOX.width} ${BLOCK_M_BOX.height}`} role="img" aria-label="McLoud Construction"><path d={BLOCK_M_PATH} fill="#1c1b19" /></svg>
          <div className="pt-switch">
            {jobs.length > 1 ? (
              <select aria-label="Choose a project" value={job?.slug || ''} onChange={e => router.push(`/customerportal/${e.target.value}`)}>
                {jobs.map(j => <option key={j.job_id} value={j.slug}>{label(j)}</option>)}
              </select>
            ) : job ? (
              <div className="pt-name">{job.project_name}<small>{job.address}</small></div>
            ) : null}
          </div>
          {job && !hideTabs && <nav className="pt-top-tabs" aria-label="Project">{tabs.map(t => (
            <a key={t.key} href={t.href} aria-current={active === t.key ? 'page' : undefined}>{t.label}</a>
          ))}</nav>}
          <button type="button" className="pt-help" aria-expanded={helpOpen} aria-haspopup="true" onClick={() => setHelpOpen(v => !v)}>Help</button>
          {helpOpen && (
            <div className="pt-helpmenu" role="dialog" aria-label="Help">
              <p>Questions? We are glad to help.</p>
              <a href={OFFICE_TEL}>Call the office {OFFICE_PHONE}</a>
              <a href={job ? `/customerportal/${job.slug}/messages` : '#'}>Ask a question</a>
              <a href="/customerportal/sign-in-methods">Sign-in methods</a>
              <button type="button" onClick={signOut}>Sign out</button>
            </div>
          )}
        </div>
      </header>
      <main id="portal-main" className="pt-main">{children}</main>
      {job && !hideTabs && <nav className="pt-tabs" aria-label="Project">{tabs.map(tabLink)}</nav>}
    </div>
  );
}
