'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import SubShell, { useSub } from './SubShell';
import { Rows, Row } from './ui';
import { fmtStamp } from '../../lib/sub/i18n';
import { supabase } from '../../lib/supabaseClient';

function Updates() {
  const { t, lang, updates, reload } = useSub();
  const router = useRouter();
  const [error, setError] = useState('');
  const unread = updates.filter(u => !u.read_at);

  async function mark(ids) {
    const { error: err } = await supabase.from('portal_notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
    if (err) setError(err.message);
    reload();
  }

  async function open(item) {
    if (!item.read_at) await mark([item.id]);
    // Only places inside this portal.
    if (item.link_path?.startsWith('/sub-portal/')) router.push(item.link_path);
  }

  return (
    <>
      <h1 className="sb-title">{t('updatesTitle')}</h1>
      {unread.length > 0 && <div className="sb-actions" style={{ marginTop: 0 }}><button type="button" className="sb-btn small" onClick={() => mark(unread.map(u => u.id))}>{t('markAllRead')}</button></div>}
      {error && <p className="sb-error" role="alert">{error}</p>}
      <Rows empty={t('noUpdates')} items={updates.map(u => (
        <li key={u.id}><Row onClick={() => open(u)} title={u.message} meta={fmtStamp(lang, u.created_at)} state={u.read_at ? null : t('unread')} tone="tan" /></li>
      ))} />
    </>
  );
}

export default function UpdatesScreen() {
  return <SubShell active="updates"><Updates /></SubShell>;
}
