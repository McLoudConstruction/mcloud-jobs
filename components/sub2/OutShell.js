'use client';
// The frame for signed out sub portal pages and the application.
import '../estimate/estimate.css';
import '../portal/portal.css';
import './sub.css';
import { SubFoot } from './SubShell';
import AuthScreen from '../AuthScreen';
import { WORDMARK } from '../../lib/brand/tokens';
import { OFFICE_PHONE, OFFICE_TEL } from '../../lib/portalCopy';

export default function OutShell({ words, wide, className = '', signIn, children }) {
  const { t, lang, setLang } = words;
  const language = <button type="button" className="sb-head-btn" onClick={() => setLang(lang === 'en' ? 'es' : 'en')} lang={lang === 'en' ? 'es' : 'en'}>{lang === 'en' ? 'Español' : 'English'}</button>;
  if (signIn) {
    return (
      <AuthScreen>
        <div className="cx cx-portal cx-sub sb-card">
          <div className="sb-card-lang">{language}</div>
          {children}
          <p className="sb-card-call"><a href={OFFICE_TEL}>{t('callOffice')} {OFFICE_PHONE}</a></p>
        </div>
      </AuthScreen>
    );
  }
  return (
    <div className={`cx cx-portal cx-sub sb-out ${className}`}>
      <header className="pt-head">
        <div className="pt-head-row">
          <img className="sb-wordmark" src={WORDMARK.src} alt={WORDMARK.alt} width={WORDMARK.width} height={WORDMARK.height} />
          <small className="sb-portal-name">{t('portalName')}</small>
          {language}
        </div>
      </header>
      <main className={`sb-out-main${wide ? ' wide' : ''}`}>{children}</main>
      <SubFoot t={t} />
    </div>
  );
}
