'use client';
// The frame for signed out sub portal pages and the application.
import '../estimate/estimate.css';
import '../portal/portal.css';
import './sub.css';
import { OFFICE_PHONE, OFFICE_TEL } from '../../lib/portalCopy';
import { Mark } from './SubShell';
import { WORDMARK } from '../../lib/brand/tokens';

export default function OutShell({ words, wide, className = '', children }) {
  const { t, lang, setLang } = words;
  return (
    <div className={`cx cx-portal cx-sub sb-out ${className}`}>
      <header className="pt-head">
        <div className="pt-head-row">
          <img className="sb-wordmark" src={WORDMARK.src} alt={WORDMARK.alt} width={WORDMARK.width} height={WORDMARK.height} />
          <small className="sb-portal-name">{t('portalName')}</small>
          <button type="button" className="sb-head-btn" onClick={() => setLang(lang === 'en' ? 'es' : 'en')} lang={lang === 'en' ? 'es' : 'en'}>{lang === 'en' ? 'Español' : 'English'}</button>
        </div>
      </header>
      <main className={`sb-out-main${wide ? ' wide' : ''}`}>{children}</main>
      <footer className="cx-foot"><div className="sb-out-main wide sb-out-foot"><Mark /><a href={OFFICE_TEL}>{t('callOffice')} {OFFICE_PHONE}</a></div></footer>
    </div>
  );
}
