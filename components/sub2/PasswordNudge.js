'use client';
// A one time suggestion to set a password, so the next sign in needs no email.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSub } from './SubShell';

export default function PasswordNudge() {
  const { t, session } = useSub();
  const [show, setShow] = useState(false);
  const key = `mcloud-subportal-password-prompt-dismissed-${session.user.id}`;
  useEffect(() => {
    try { if (!window.localStorage.getItem(key)) setShow(true); } catch { /* private browsing */ }
  }, [key]);
  function dismiss() {
    try { window.localStorage.setItem(key, '1'); } catch { /* private browsing */ }
    setShow(false);
  }
  if (!show) return null;
  return (
    <div className="pt-banner">
      <strong>{t('skipLinkTitle')}</strong>
      <p style={{ margin: '4px 0 0' }}>{t('skipLinkText')}</p>
      <div className="sb-actions">
        <Link className="sb-btn small" href="/sub-portal/settings#password" onClick={dismiss}>{t('setPassword')}</Link>
        <button type="button" className="sb-link" onClick={dismiss}>{t('maybeLater')}</button>
      </div>
    </div>
  );
}
