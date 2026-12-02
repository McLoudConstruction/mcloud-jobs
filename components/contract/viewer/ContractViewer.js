'use client';
// The contract as a document viewer. A wide screen shows the printed letter
// pages. A phone shows the same wording reflowed at a readable size, because a
// whole letter page is far too small to read there. Download and print always
// use the printed pages.
import { useCallback, useEffect, useRef, useState } from 'react';
import '../../estimate/estimate.css';
import './viewer.css';
import PageSvg from './PageSvg';
import ResidentialTerms from '../ResidentialTerms';
import CommercialTerms from '../CommercialTerms';
import { WORDMARK } from '../../../lib/brand/tokens';
import { contractKind } from '../../../lib/contractText';
import { contractNotice } from '../../../lib/contractNotice';
import { fmtMoneyLoose } from '../../../lib/format';
import { docFilename } from '../../../lib/docFilename';
import ContractLienNotice from '../../ContractLienNotice';

const ZOOMS = [0.75, 0.9, 1, 1.15, 1.3, 1.5];

async function layout(job, company, withSignature) {
  const { layoutContract } = await import('../../../lib/pdf/contractPdf');
  return layoutContract({ job, company, withSignature });
}

export default function ContractViewer({ job, company, back, children, signable = false }) {
  const { commercial, party } = contractKind(job);
  const Terms = commercial ? CommercialTerms : ResidentialTerms;
  const [screen, setScreen] = useState(null);
  const [full, setFull] = useState(null);
  const [failed, setFailed] = useState('');
  const [zoom, setZoom] = useState(2);
  const [at, setAt] = useState(0);
  const [atSheet, setAtSheet] = useState(false);
  const scroller = useRef(null);
  const sheet = useRef(null);
  const hasSheet = !!children;

  useEffect(() => {
    let live = true;
    (async () => {
      const whole = await layout(job, company, true);
      const shown = hasSheet ? await layout(job, company, false) : whole;
      if (live) { setFull(whole); setScreen(shown); }
    })().catch(err => { console.error(err); if (live) setFailed('The printed pages could not be drawn.'); });
    return () => { live = false; };
  }, [job, company, hasSheet]);

  const pages = screen?.pages || [];

  // Which page is being read, for the page counter and the thumbnails.
  const track = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    const line = box.getBoundingClientRect().top + box.clientHeight / 3;
    const slots = [...box.querySelectorAll('[data-slot]')];
    const atEnd = box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    let index = atEnd ? slots.length - 1 : 0;
    if (!atEnd) slots.forEach((el, i) => { if (el.getBoundingClientRect().top <= line) index = i; });
    setAt(index);
  }, []);

  useEffect(() => {
    const el = sheet.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new IntersectionObserver(([entry]) => setAtSheet(entry.isIntersecting), { threshold: 0.05 });
    seen.observe(el);
    return () => seen.disconnect();
  }, [hasSheet, screen]);

  const go = index => scroller.current?.querySelectorAll('[data-slot]')[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const toSheet = () => sheet.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  async function download() {
    try {
      const { saveBytes } = await import('../../estimate/pdfActions');
      saveBytes((full || await layout(job, company, true)).bytes, docFilename('Contract', job.customer_name));
    } catch (err) {
      console.error(err);
      setFailed('The download did not work. Please try again.');
    }
  }

  const onSheet = hasSheet && at >= pages.length;
  const counter = !pages.length ? '' : onSheet ? 'Signature' : `Page ${at + 1} of ${pages.length}`;

  return (
    <div className="cx ct">
      <div className="ct-screen">
        <header className="ct-top">
          <div className="ct-back">{back}</div>
          <img className="ct-mark" src={WORDMARK.src} width={WORDMARK.width} height={WORDMARK.height} alt={WORDMARK.alt} />
          <div className="ct-controls">
            <span className="ct-count" aria-live="polite">{counter}</span>
            <button type="button" className="ct-quiet ct-zoom" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(z => z - 1)}>&minus;</button>
            <span className="ct-count ct-zoom">{Math.round(ZOOMS[zoom] * 100)}%</span>
            <button type="button" className="ct-quiet ct-zoom" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(z => z + 1)}>+</button>
          </div>
          <div className="ct-actions">
            <button type="button" className="ct-quiet ct-link" onClick={download}>Download<span className="ct-wide"> PDF</span></button>
            <button type="button" className="ct-quiet ct-link ct-wide" onClick={() => window.print()} disabled={!full}>Print</button>
            {signable && <button type="button" className="ct-go ct-wide" onClick={toSheet}>Go to signature</button>}
          </div>
        </header>

        <div className="ct-body">
          <nav className="ct-thumbs" aria-label="Pages">
            {pages.map((marks, i) => (
              <button type="button" key={i} className={at === i ? 'is-on' : ''} aria-label={`Page ${i + 1}`} aria-current={at === i || undefined} onClick={() => go(i)}>
                <PageSvg marks={marks} hidden /><span>{i + 1}</span>
              </button>
            ))}
            {hasSheet && pages.length > 0 && (
              <button type="button" className={onSheet ? 'is-on' : ''} aria-label="Signature" onClick={() => go(pages.length)}>
                <i aria-hidden="true">&#9998;</i><span>{signable ? 'Sign' : 'Signature'}</span>
              </button>
            )}
          </nav>
          <main className="ct-scroll" ref={scroller} onScroll={track} style={{ '--zoom': ZOOMS[zoom] }}>
            {failed && <p className="ct-status" role="alert">{failed}</p>}
            <div className="ct-pages">
              {!pages.length && !failed && <p className="ct-status" role="status">Opening your contract&hellip;</p>}
              {pages.map((marks, i) => (
                <div className="ct-slot" data-slot key={i}><PageSvg marks={marks} label={`Contract page ${i + 1} of ${pages.length}`} /></div>
              ))}
            </div>
            <div className="ct-reflow">
              <div className="ct-paper">
                <Terms job={job} />
                {!hasSheet && <Signed job={job} party={party} />}
              </div>
            </div>
            {hasSheet && <section className="ct-sheet ct-paper" data-slot ref={sheet} aria-label="Signature">{children}</section>}
          </main>
        </div>

        {signable && !atSheet && (
          <div className="ct-dock">
            <div><span>Total</span><strong>{fmtMoneyLoose(job.contract_price)}</strong></div>
            <button type="button" className="ct-go" onClick={toSheet}>Go to signature</button>
          </div>
        )}
      </div>

      <div className="ct-print" aria-hidden="true">
        {full?.pages.map((marks, i) => <div className="ct-sheet-print" key={i}><PageSvg marks={marks} hidden /></div>)}
      </div>
      <style>{'@page { size: letter; margin: 0; }'}</style>
    </div>
  );
}

// The finished signature, for the phone view of a signed contract.
function Signed({ job, party }) {
  const signed = job.contract_signatures?.owner;
  return (
    <div className="ct-signed">
      <h3>Signature</h3>
      {contractNotice(job) === 'statutory' && (
        <>
          <ContractLienNotice />
          <p>By signing below, the {party} acknowledges receiving the Notice to Owner above before making any payment, and agrees to this contract.</p>
        </>
      )}
      {signed?.signature && <img src={signed.signature} alt={`${party} signature`} />}
      <p>{signed?.name ? `${party}: ${signed.name}` : party}{signed?.date ? ` · ${new Date(`${signed.date}T00:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}` : ''}</p>
    </div>
  );
}
