'use client';
// The frame of the redesigned sub portal: wordmark, company name, updates,
// settings and language buttons; labeled tabs at the bottom on a phone and along the top on
// a desktop. Crew logins get no Pay tab.
import { createContext, useContext } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import '../estimate/estimate.css';
import '../portal/portal.css';
import './sub.css';
import { supabase } from '../../lib/supabaseClient';
import { BLOCK_M_PATH, BLOCK_M_BOX, WORDMARK } from '../../lib/brand/tokens';
import { OFFICE_PHONE, OFFICE_TEL } from '../../lib/portalCopy';
import { todoList } from '../../lib/sub/logic';
import { useLang } from './lang';
import useSubAll from './useSubAll';
import { Icon } from './ui';

const Ctx = createContext(null);
export const useSub = () => useContext(Ctx);

export function Mark() {
  return <svg className="pt-mark" viewBox={`0 0 ${BLOCK_M_BOX.width} ${BLOCK_M_BOX.height}`} role="img" aria-label="McLoud Construction"><path d={BLOCK_M_PATH} fill="#1c1b19" /></svg>;
}

export function SubFoot({ t }) {
  return <footer className="cx-foot"><div className="sb-out-main wide sb-out-foot"><Mark /><a href={OFFICE_TEL}>{t('callOffice')} {OFFICE_PHONE}</a></div></footer>;
}

export function tabsFor(role) {
  const tabs = [
    { key: 'today', href: '/sub-portal/dashboard', word: 'tabToday' },
    { key: 'work', href: '/sub-portal/work-orders', word: 'tabWork' },
    { key: 'schedule', href: '/sub-portal/calendar', word: 'tabSchedule' },
    { key: 'pay', href: '/sub-portal/invoices', word: 'tabPay', adminOnly: true },
    { key: 'messages', href: '/sub-portal/messages', word: 'tabMessages' },
  ];
  return tabs.filter(t => !t.adminOnly || role === 'admin');
}

export default function SubShell({ active, children }) {
  const router = useRouter();
  const data = useSubAll();
  const words = useLang(data.me?.language);
  const { t, lang, setLang } = words;
  const { state, company, role } = data;

  async function signOut() {
    await supabase.auth.signOut();
    router.replace('/sub-portal/login');
  }

  const tabs = state === 'ready' ? tabsFor(role) : [];
  const unreadUpdates = data.updates.filter(u => !u.read_at).length;
  const payWaiting = role === 'admin' ? todoList({ role, today: new Date(), workOrders: data.workOrders, waivers: data.waivers }).filter(i => i.type === 'waiver' || i.type === 'invoice').length : 0;
  const badge = { messages: data.unread, pay: payWaiting };

  let body = null;
  if (state === 'loading') body = <p className="pt-center sb-muted" role="status">{t('loading')}</p>;
  else if (state === 'error') body = <div className="pt-center" role="alert"><p>{t('loadFailed')}</p><button type="button" className="sb-btn" onClick={data.reload}>{t('tryAgain')}</button></div>;
  else if (state === 'unlinked') body = (
    <div className="pt-center">
      <h1 className="sb-title">{t('notLinkedTitle')}</h1>
      <p>{t('notLinked')}</p>
      <div className="sb-actions" style={{ justifyContent: 'center' }}>
        <a className="sb-btn primary" href={OFFICE_TEL}>{t('callOffice')} {OFFICE_PHONE}</a>
        <button type="button" className="sb-btn" onClick={signOut}>{t('signOut')}</button>
      </div>
    </div>
  );
  else body = <Ctx.Provider value={{ ...data, ...words, signOut }}>{data.failed ? <p className="sb-error" role="alert">{t('loadFailed')} <button type="button" className="sb-link" onClick={data.reload}>{t('tryAgain')}</button></p> : null}{typeof children === 'function' ? children() : children}</Ctx.Provider>;

  return (
    <div className="cx cx-portal cx-sub">
      <a className="cx-sr" href="#sub-main">{t('skip')}</a>
      <header className="pt-head">
        <div className="pt-head-row">
          <Link href="/sub-portal/dashboard" aria-label={t('tabToday')} className="sb-wordmark-link">
            <img className="sb-wordmark" src={WORDMARK.src} alt={WORDMARK.alt} width={WORDMARK.width} height={WORDMARK.height} />
          </Link>
          <div className="pt-switch sb-co">
            <span>{company?.company_name || t('portalName')}</span>
            {role ? <small>{t(role === 'admin' ? 'roleAdmin' : 'roleCrew')}</small> : null}
          </div>
          {tabs.length > 0 && (
            <nav className="pt-top-tabs" aria-label={t('portalName')}>
              {tabs.map(tab => <Link key={tab.key} href={tab.href} aria-current={active === tab.key ? 'page' : undefined}>{t(tab.word)}{badge[tab.key] ? ` (${badge[tab.key]})` : ''}</Link>)}
            </nav>
          )}
          <span className="sb-head-end" />
          {state === 'ready' && (
            <>
              <Link className="sb-head-btn" href="/sub-portal/notifications" aria-current={active === 'updates' ? 'page' : undefined} aria-label={`${t('updates')}${unreadUpdates ? `, ${t('waitingCount', { n: unreadUpdates })}` : ''}`}>
                <Icon name="bell" />{unreadUpdates ? <span className="sb-badge" aria-hidden="true">{unreadUpdates > 9 ? '9+' : unreadUpdates}</span> : null}
              </Link>
              <Link className="sb-head-btn" href="/sub-portal/settings" aria-current={active === 'company' ? 'page' : undefined} aria-label={t(role === 'admin' ? 'company' : 'account')} title={t(role === 'admin' ? 'company' : 'account')}>
                <Icon name="settings" />
              </Link>
            </>
          )}
          <button type="button" className="sb-head-btn" onClick={() => setLang(lang === 'en' ? 'es' : 'en', { signedIn: true })} lang={lang === 'en' ? 'es' : 'en'} aria-label={lang === 'en' ? 'Cambiar a español' : 'Switch to English'}>{lang === 'en' ? 'ES' : 'EN'}</button>
        </div>
      </header>
      <main className="pt-main" id="sub-main">{body}</main>
      <SubFoot t={t} />
      {tabs.length > 0 && (
        <nav className="pt-tabs" style={{ '--tabs': tabs.length }} aria-label={t('portalName')}>
          {tabs.map(tab => (
            <Link key={tab.key} href={tab.href} className="pt-tab" aria-current={active === tab.key ? 'page' : undefined}>
              <Icon name={tab.key} />
              <span>{t(tab.word)}</span>
              {badge[tab.key] ? <span className="pt-dot" aria-label={t('waitingCount', { n: badge[tab.key] })} /> : null}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
