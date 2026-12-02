'use client';
// The frame every customer facing page shares: brand header, actions, footer.
import './estimate.css';
import './letter.css';
import { WORDMARK, BLOCK_M_PATH, BLOCK_M_BOX } from '../../lib/brand/tokens';
import { COMPANY_DEFAULTS, legalLine } from '../../lib/companyProfile';

// letter: the card-light proposal look (letter.css). Other pages leave it off.
// slim: short message screens (confirmations, notices, loading and errors).
export default function Shell({ company = COMPANY_DEFAULTS, actions, back, children, bottom, letter = false, slim = false }) {
  return (
    <div className={['cx cx-page', letter && 'cx-letter', slim && 'cx-slim'].filter(Boolean).join(' ')}>
      <header className="cx-top">
        {letter && back && <div className="cx-back">{back}</div>}
        <div className="cx-wrap cx-top-row">
          {!letter && back}
          <img className="cx-wordmark" src={WORDMARK.src} width={WORDMARK.width} height={WORDMARK.height} alt={WORDMARK.alt} />
          <div className="cx-actions">{actions}</div>
        </div>
      </header>
      <main className="cx-wrap">{children}</main>
      <footer className="cx-foot">
        <div className="cx-wrap cx-foot-row">
          <svg viewBox={`0 0 ${BLOCK_M_BOX.width} ${BLOCK_M_BOX.height}`} width="34" height="29" aria-hidden="true"><path d={BLOCK_M_PATH} fill="currentColor" /></svg>
          <span>{legalLine({ ...COMPANY_DEFAULTS, ...company })}</span>
          <span className="cx-foot-contact">
            {company.phone && <a href={`tel:${company.phone.replace(/[^\d+]/g, '')}`}>{company.phone}</a>}
            {company.website && <a href={`https://${company.website}`} target="_blank" rel="noopener noreferrer">{company.website}</a>}
            {company.email && <a href={`mailto:${company.email}`}>{company.email}</a>}
          </span>
        </div>
      </footer>
      {bottom}
    </div>
  );
}
