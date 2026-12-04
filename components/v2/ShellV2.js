'use client';
// The new layout: a sidebar of places on a computer, a bottom bar on a phone,
// search everywhere and one New button.
import VoiceNoteRecorder from '../VoiceNoteRecorder';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { useStaffAuth } from '../../lib/staffAuthContext';
import { canAccessPath, ROLE_LABELS } from '../../lib/permissions';
import { initialsFor, displayNameFor } from '../../lib/userDisplay';
import { startPhotoQueueWatchers } from '../../lib/jobPhotos';
import { useTheme } from '../../lib/useTheme';
import { useLayout } from '../../lib/useLayout';
import { placesFor, locate, jobIdFromPath } from '../../lib/layoutNav';
import { appHref, jobHref } from '../../lib/links';
import { notify } from '../../lib/dialogs';
import { WORDMARK } from '../../lib/brand/tokens';
import StaffAvatar from '../StaffAvatar';
import BottomSheet from '../BottomSheet';
import CommandBar from './CommandBar';
import { PLACE_ICONS, SearchIcon, PlusIcon, BellIcon } from './icons';

function useUnread() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let live = true;
    async function load() {
      const [a, b] = await Promise.all([
        supabase.from('notifications').select('*', { count: 'exact', head: true }).eq('read', false).eq('dismissed', false),
        supabase.from('job_questions').select('*', { count: 'exact', head: true }).eq('sender', 'customer').is('read_at', null),
      ]);
      if (live) setCount((a.count || 0) + (b.count || 0));
    }
    load();
    const channel = supabase
      .channel(`shell-unread-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_questions' }, load)
      .subscribe();
    return () => { live = false; supabase.removeChannel(channel); };
  }, []);
  return count;
}

export default function ShellV2({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const layout = useLayout();
  const { fullName, email, role, photoPath } = useStaffAuth();
  const unread = useUnread();
  const [command, setCommand] = useState(null); // null closed, else the starting text
  const [newOpen, setNewOpen] = useState(false); // the sheet over the phone's plus button
  const [dropOpen, setDropOpen] = useState(false); // the dropdown under New on a computer
  const dropRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [voiceJob, setVoiceJob] = useState(null); // the job being recorded for

  useEffect(() => startPhotoQueueWatchers(), []);
  useEffect(() => { setMenuOpen(false); setNewOpen(false); setDropOpen(false); setCommand(null); }, [pathname]);

  useEffect(() => {
    if (!dropOpen) return undefined;
    const outside = e => { if (!dropRef.current?.contains(e.target)) setDropOpen(false); };
    const escape = e => { if (e.key === 'Escape') { setDropOpen(false); dropRef.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [dropOpen]);

  useEffect(() => {
    const typing = el => el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCommand(c => (c === null ? '' : null)); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(document.activeElement)) return;
      if (e.key === 'n' && canAccessPath(role, '/jobs/new')) router.push(appHref('newJob'));
      if (e.key === '/' && !pathname.endsWith('/estimate-builder')) { e.preventDefault(); setCommand(''); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [role, router, pathname]);

  const places = placesFor(path => canAccessPath(role, path));
  const here = locate(pathname);
  const place = here && places.find(p => p.key === here.place.key);
  // The row of pages only shows on a place's own pages, not inside one record.
  const showPages = place && place.pages.length > 1 && place.pages.some(p => p.href === pathname);
  const name = displayNameFor(fullName, email);
  const jobId = jobIdFromPath(pathname);
  const canJobs = canAccessPath(role, '/jobs');
  const dot = key => (key === 'inbox' && unread > 0 ? <span className="v2-badge">{unread > 99 ? '99+' : unread}</span> : null);
  const avatar = size => (photoPath ? <StaffAvatar name={fullName} email={email} photoPath={photoPath} size={size} /> : <span className="v2-initials" style={{ width: size, height: size }}>{initialsFor(fullName, email)}</span>);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  async function syncNow() {
    if (syncing) return;
    setSyncing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/integrations/calendar-sync-now', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed.');
      notify('Calendars synced.');
    } catch (err) {
      notify(err.message || 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  const newActions = [
    canAccessPath(role, '/jobs/new') && { key: 'job', label: 'New job', sub: 'A new lead or job', run: () => router.push(appHref('newJob')) },
    canAccessPath(role, '/sales') && { key: 'lead', label: 'New lead', sub: 'Someone who is not a job yet', run: () => router.push(appHref('leads', { new: '1' })) },
    // Everything about a job lives inside that job. A receipt is the one thing
    // that can start from anywhere, since it is often in hand before the job is open.
    ...(canJobs ? (jobId ? [
      { key: 'voice', label: 'Voice note', sub: 'Record it, play it back on the estimate', run: () => setVoiceJob(jobId) },
      { key: 'walk', label: 'Start walkthrough', sub: 'Rooms, photos and priced items', run: () => router.push(`/jobs/${jobId}/walkthrough`) },
      { key: 'photo', label: 'Photo', sub: 'Add photos to this job', run: () => router.push(jobHref(jobId, 'photos')) },
      { key: 'log', label: 'Daily log', sub: 'Staff only note for today', run: () => router.push(jobHref(jobId, 'internalUpdates')) },
      { key: 'receipt', label: 'Receipt or cost', sub: 'Add a cost to this job', run: () => router.push(jobHref(jobId, 'jobCosts')) },
    ] : [
      { key: 'receipt', label: 'Receipt or cost', sub: 'Pick the job it belongs to', run: () => setCommand('receipt ') },
    ]) : []),
  ].filter(Boolean);

  const menuItems = (
    <>
      <button type="button" className="more-sheet-link" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
      <button type="button" className="more-sheet-link" onClick={() => layout.save({ big_targets: !layout.big }).catch(err => notify(err.message))}>{layout.big ? 'Normal size buttons' : 'Bigger buttons and text'}</button>
      <button type="button" className="more-sheet-link" onClick={syncNow} disabled={syncing}>{syncing ? 'Syncing calendars…' : 'Sync calendars now'}</button>
      <button type="button" className="more-sheet-link" onClick={() => layout.save({ new_layout: false }).catch(err => notify(err.message))}>Use the old layout</button>
      <button type="button" className="more-sheet-link" onClick={signOut}>Sign out</button>
    </>
  );

  return (
    <div className="shell v2">
      <aside className="v2-side">
        <Link href={appHref('today')} className="v2-wordmark" aria-label="McLoud Construction, Today"><img src={WORDMARK.src} alt={WORDMARK.alt} /></Link>
        <nav aria-label="Main">
          {places.map(p => {
            const Icon = PLACE_ICONS[p.key];
            const active = here?.place.key === p.key;
            return (
              <Link key={p.key} href={p.href} title={p.label} className={`v2-nav ${p.key === 'settings' ? 'v2-nav-settings' : ''} ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
                <Icon /><span>{p.label}</span>{dot(p.key)}
              </Link>
            );
          })}
        </nav>
        <div className="v2-me">
          {menuOpen && <div className="v2-menu v2-me-menu">{menuItems}</div>}
          <button type="button" aria-expanded={menuOpen} aria-label={`Account menu for ${name}`} onClick={() => setMenuOpen(o => !o)}>
            {avatar(32)}
            <span><b>{name}</b><small>{ROLE_LABELS[role] || ''}</small></span>
          </button>
        </div>
      </aside>

      <div className="v2-main">
        <header className="v2-top">
          <button type="button" className="v2-search" onClick={() => setCommand('')}>
            <SearchIcon width="18" height="18" /><span>Search or do anything</span><kbd>Ctrl K</kbd>
          </button>
          <Link href="/notifications" className="v2-icon-btn v2-desk" aria-label={unread ? `Alerts, ${unread} unread` : 'Alerts'}><BellIcon />{unread > 0 && <i />}</Link>
          {newActions.length > 0 && (
            <div className="v2-new v2-desk" ref={dropRef}>
              <button type="button" className="v2-btn v2-primary" aria-expanded={dropOpen} aria-controls="v2-new-menu" onClick={() => setDropOpen(o => !o)}><PlusIcon width="16" height="16" /> New</button>
              {dropOpen && (
                <div id="v2-new-menu" className="v2-menu v2-new-menu">
                  {newActions.map(a => (
                    <button key={a.key} type="button" className="v2-sheet-row" onClick={() => { setDropOpen(false); a.run(); }}>
                      <b>{a.label}</b><small>{a.sub}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <button type="button" className="v2-avatar-btn v2-phone" aria-label="More places and your account" onClick={() => setMenuOpen(true)}>{avatar(40)}</button>
        </header>

        {showPages && (
          <nav className="v2-tabbar" aria-label={`${place.label} pages`}>
            {place.pages.map(p => (
              <Link key={p.href} href={p.href} className={`v2-tab ${p.href === pathname ? 'active' : ''}`} aria-current={p.href === pathname ? 'page' : undefined}>
                {p.label}{p.href === '/notifications' && unread > 0 && <small>{unread > 99 ? '99+' : unread}</small>}
              </Link>
            ))}
          </nav>
        )}

        <main className="shell-content v2-content">
          {children}
        </main>

        <nav className="v2-bottom" aria-label="Main">
          {['today', 'jobs', 'new', 'calendar', 'inbox'].map(key => {
            if (key === 'new') {
              return newActions.length ? <button key={key} type="button" className="v2-bottom-new" aria-label="New" onClick={() => setNewOpen(true)}><PlusIcon width="24" height="24" /></button> : <span key={key} />;
            }
            const p = places.find(x => x.key === key);
            if (!p) return <span key={key} />;
            const Icon = PLACE_ICONS[key];
            return <Link key={key} href={p.href} className={`v2-bottom-link ${here?.place.key === key ? 'active' : ''}`}><span><Icon width="22" height="22" />{dot(key)}</span>{p.label}</Link>;
          })}
        </nav>
      </div>

      <BottomSheet open={newOpen} onClose={() => setNewOpen(false)} title="New">
        {newActions.map(a => (
          <button key={a.key} type="button" className="v2-sheet-row" onClick={() => { setNewOpen(false); a.run(); }}>
            <b>{a.label}</b><small>{a.sub}</small>
          </button>
        ))}
      </BottomSheet>

      <div className="v2-phone">
        <BottomSheet open={menuOpen && typeof window !== 'undefined' && window.innerWidth < 900} onClose={() => setMenuOpen(false)} title={name}>
          {places.filter(p => !['today', 'jobs', 'calendar', 'inbox'].includes(p.key)).map(p => {
            const Icon = PLACE_ICONS[p.key];
            return <Link key={p.key} href={p.href} className="more-sheet-link" onClick={() => setMenuOpen(false)}><Icon className="more-sheet-icon" />{p.label}</Link>;
          })}
          <div className="more-sheet-divider" />
          {menuItems}
        </BottomSheet>
      </div>

      {voiceJob && <VoiceNoteRecorder jobId={voiceJob} open onClose={() => setVoiceJob(null)} />}
      <CommandBar open={command !== null} initial={command || ''} role={role} onClose={() => setCommand(null)} />
    </div>
  );
}
