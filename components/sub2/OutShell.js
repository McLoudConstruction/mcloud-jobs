'use client';
// The frame for signed out sub portal pages and the application.
import '../estimate/estimate.css';
import '../portal/portal.css';
import './sub.css';
import { OFFICE_PHONE, OFFICE_TEL } from '../../lib/portalCopy';
import { Mark } from './SubShell';

export default function OutShell({ words, wide, children }) {
  const { t, lang, setLang } = words;
  return (
    <div className="cx cx-portal cx-sub sb-out">
      <header className="pt-head">
        <div className="pt-head-row">
          <Mark />
          <div className="pt-switch sb-co"><span>McLoud Construction</span><small>{t('portalName')}</small></div>
          <button type="button" className="sb-head-btn" onClick={() => setLang(lang === 'en' ? 'es' : 'en')} lang={lang === 'en' ? 'es' : 'en'}>{lang === 'en' ? 'Español' : 'English'}</button>
        </div>
      </header>
      <main className={`sb-out-main${wide ? ' wide' : ''}`}>{children}</main>
      <footer className="cx-foot"><div className="sb-out-main wide" style={{ paddingTop: 0, paddingBottom: 0 }}><a href={OFFICE_TEL}>{t('callOffice')} {OFFICE_PHONE}</a></div></footer>
    </div>
  );
}
