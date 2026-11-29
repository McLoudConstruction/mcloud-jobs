'use client';
// The guided estimate: Your Project, What We'll Do, Choices or Options,
// Investment, Timeline, Next Steps.
import { useMemo, useState } from 'react';
import { summarize, compareChoices } from '../../lib/estimateDocument';
import { durationLabel } from '../../lib/estimateModel';
import { Money, Photo, Lines, Section, money, videoEmbed } from './parts';

function ValidNotice({ doc, bookingSlot }) {
  if (doc.signed || doc.submitted || !doc.validUntilLabel) return null;
  const expired = doc.daysLeft !== null && doc.daysLeft < 0;
  const soon = !expired && doc.daysLeft !== null && doc.daysLeft <= 7;
  if (expired) return <div className="cx-notice cx-notice-warn" role="status">This estimate was valid through {doc.validUntilLabel}. Contact us and we will confirm pricing before you decide.{bookingSlot}</div>;
  if (soon) return <div className="cx-notice" role="status">{doc.daysLeft === 0 ? 'This estimate is valid through today.' : `This estimate is valid for ${doc.daysLeft} more day${doc.daysLeft === 1 ? '' : 's'}, through ${doc.validUntilLabel}.`}{bookingSlot}</div>;
  return null;
}

function YourProject({ doc, step }) {
  const embed = doc.videoUrl ? videoEmbed(doc.videoUrl) : null;
  const { preparer } = doc;
  return (
    <Section id="project" kicker={step('project')} title="Your project">
      <dl className="cx-facts">
        <div><dt>Prepared for</dt><dd>{doc.client.name || 'You'}{doc.client.contact ? `, ${doc.client.contact}` : ''}</dd></div>
        {doc.projectAddress && <div><dt>Address</dt><dd>{doc.projectAddress}</dd></div>}
        <div><dt>Estimate</dt><dd>{doc.number || 'Draft'}, {doc.dateLabel}</dd></div>
        {doc.validUntilLabel && !doc.signed && <div><dt>Valid until</dt><dd>{doc.validUntilLabel}</dd></div>}
      </dl>
      {doc.summary && <p className="cx-lead">{doc.summary}</p>}
      {(preparer || doc.recommendation) && (
        <div className="cx-note">
          {preparer?.photoUrl && <img className="cx-face" src={preparer.photoUrl} alt={preparer.name} />}
          <div>
            {doc.recommendation && <p>{doc.recommendation}</p>}
            {preparer && <p className="cx-muted"><strong>{preparer.name}</strong>{preparer.bio ? `. ${preparer.bio}` : ''}</p>}
          </div>
        </div>
      )}
      {doc.videoUrl && (embed
        ? <div className="cx-video cx-noprint"><iframe src={embed} title="Welcome video" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
        : <p><a className="cx-link" href={doc.videoUrl} target="_blank" rel="noopener noreferrer">Watch a short welcome video</a></p>)}
    </Section>
  );
}

function WhatWeDo({ doc, step, onOpen, lineExtra }) {
  const gc = doc.generalConditions;
  if (!doc.baseLines.length && !doc.materials.length && !gc) return null;
  return (
    <Section id="work" kicker={step('work')} title="What we'll do">
      {doc.baseLines.length > 0 && <p className="cx-muted">Tap any line to see more.</p>}
      <Lines lines={doc.baseLines} onOpen={onOpen} renderExtra={lineExtra} />
      {gc && (
        <div className="cx-card cx-gc">
          <div className="cx-card-head"><h3>{gc.label}</h3><span className="cx-price">{money(gc.price || 0)}</span></div>
          <p className="cx-muted">{gc.description || 'The shared costs of running your project.'} Charged once, however much you select.</p>
          <Lines lines={gc.lines} onOpen={onOpen} renderExtra={lineExtra} />
        </div>
      )}
      {doc.materials.length > 0 && (
        <>
          <h3>Materials</h3>
          <div className="cx-photos">{doc.materials.map((m, i) => <Photo key={i} url={m.url} caption={m.description} small />)}</div>
        </>
      )}
    </Section>
  );
}

function Compare({ doc }) {
  const rows = useMemo(() => compareChoices(doc).filter(r => !r.same), [doc]);
  const totals = doc.choices.map(c => summarize(doc, { choiceId: c.id }));
  return (
    <div className="cx-scroll">
      <table className="cx-table">
        <caption>Only the differences are listed.</caption>
        <thead><tr><th scope="col"><span className="cx-sr">Item</span></th>{doc.choices.map(c => <th scope="col" key={c.id}>{c.tag}</th>)}</tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell, i) => <td key={i} className={cell ? '' : 'cx-no'}>{!cell ? 'Not included' : cell === row.label ? 'Included' : cell}</td>)}
            </tr>
          ))}
          <tr className="cx-total-row"><th scope="row">Price</th>{totals.map((t, i) => <td key={i}>{money(t.total)}</td>)}</tr>
          {totals.some(t => t.deposit > 0) && <tr><th scope="row">Due at approval</th>{totals.map((t, i) => <td key={i}>{money(t.deposit)}</td>)}</tr>}
          {totals.some(t => t.durationDays) && <tr><th scope="row">Time on site</th>{totals.map((t, i) => <td key={i}>{durationLabel(t.durationDays) || 'To be confirmed'}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

function Choices({ doc, step, picks, readOnly, onOpen, lineExtra, itemExtra }) {
  const [comparing, setComparing] = useState(false);
  if (!doc.choices.length) return null;
  return (
    <Section id="choices" kicker={step('choices')} title="Your Choices">
      <p className="cx-lead">Pick one. Each Choice is a complete plan with its own price.</p>
      <div className="cx-cards">
        {doc.choices.map(c => {
          const totals = summarize(doc, { choiceId: c.id });
          const selected = picks.choiceId === c.id;
          const saved = picks.savedChoiceId === c.id;
          return (
            <article key={c.id} className={`cx-card${selected ? ' cx-selected' : ''}`} data-choice-id={c.id} data-choice-label={c.tag}>
              <p className="cx-tag">{c.tag}{c.recommended && <span className="cx-badge">Recommended</span>}</p>
              <h3>{c.name || c.tag}</h3>
              <p className="cx-price cx-price-big">{money(totals.total)}</p>
              <ul className="cx-meta">
                {totals.deposit > 0 && <li>{money(totals.deposit)} due at approval</li>}
                {totals.durationDays && <li>{durationLabel(totals.durationDays)}</li>}
              </ul>
              {c.description && <p>{c.description}</p>}
              {c.recommended && doc.recommendation && <p className="cx-reason">{doc.recommendation}</p>}
              <details className="cx-more" onToggle={e => { if (e.currentTarget.open) onOpen?.({ id: c.id, text: c.tag, kind: 'choice' }); }}>
                <summary>What is included</summary>
                <Lines lines={c.lines} onOpen={onOpen} renderExtra={lineExtra} />
              </details>
              {itemExtra?.({ id: c.id, kind: 'choice', label: c.tag })}
              <button type="button" className={`cx-btn cx-btn-block${selected ? ' cx-btn-on' : ' cx-btn-primary'} cx-noprint`} aria-pressed={selected}
                onClick={() => picks.pickChoice(c.id)} disabled={readOnly || !!picks.busy}>
                {picks.busy === c.id ? 'Saving…' : saved || (selected && !picks.save) ? `${c.tag} selected` : `Select ${c.tag}`}
              </button>
            </article>
          );
        })}
      </div>
      {doc.choices.length > 1 && (
        <div className="cx-noprint">
          <button type="button" className="cx-btn" aria-expanded={comparing} onClick={() => { setComparing(v => !v); if (!comparing) onOpen?.({ id: 'compare', text: 'Compare Choices', kind: 'compare' }); }}>
            {comparing ? 'Hide comparison' : 'Compare Choices'}
          </button>
          {comparing && <Compare doc={doc} />}
        </div>
      )}
    </Section>
  );
}

function Options({ doc, step, picks, readOnly, onOpen, lineExtra, itemExtra }) {
  if (!doc.options.length) return null;
  return (
    <Section id="options" kicker={step('options')} title={doc.baseLines.length || doc.choices.length ? 'Add Options' : 'Your Options'}>
      <p className="cx-lead">Select any that you want. Your total updates as you go.</p>
      <div className="cx-stack">
        {doc.options.map((o, i) => {
          const on = picks.optionIds.includes(o.id);
          return (
            <article key={o.id} className={`cx-card${on ? ' cx-selected' : ''}`}>
              <p className="cx-tag">Option {i + 1}</p>
              <div className="cx-card-head"><h3>{o.label}</h3><span className="cx-price">{money(o.price || 0)}</span></div>
              {o.description && <p>{o.description}</p>}
              {o.durationDays && <p className="cx-muted">{durationLabel(o.durationDays)}</p>}
              {o.lines.length > 0 && (
                <details className="cx-more" onToggle={e => { if (e.currentTarget.open) onOpen?.({ id: o.id, text: o.label, kind: 'option' }); }}>
                  <summary>What is included</summary>
                  <Lines lines={o.lines} onOpen={onOpen} renderExtra={lineExtra} />
                </details>
              )}
              {itemExtra?.({ id: o.id, kind: 'option', label: o.label })}
              <label className="cx-check cx-noprint">
                <input type="checkbox" checked={on} disabled={readOnly || picks.busy === o.id || picks.busy === 'submit'} onChange={e => picks.toggleOption(o.id, e.target.checked)} />
                <span>{on ? 'Added to your project' : 'Add to my project'}</span>
              </label>
            </article>
          );
        })}
      </div>
    </Section>
  );
}

function Investment({ doc, step, totals }) {
  const rows = [];
  if (totals.choice) rows.push([`${totals.choice.tag}: ${totals.choice.name || ''}`.replace(/: $/, ''), totals.choice.price]);
  else if (!doc.choices.length && (totals.base > 0 || doc.baseLines.length)) rows.push([doc.options.length ? (doc.projectType === 'commercial' ? 'Base bid' : 'Base scope') : 'Project total', totals.base]);
  if (totals.generalConditionsApplies) rows.push([doc.generalConditions.label, totals.generalConditions]);
  for (const o of totals.selected) rows.push([o.label, o.price]);
  return (
    <Section id="investment" kicker={step('investment')} title="Your investment">
      {!doc.priced ? <p className="cx-lead">Your price is being finalized.</p> : (
        <>
          {totals.needsChoice && <p className="cx-lead">Choose one of the Choices above to see your total.</p>}
          <ul className="cx-sum">
            {rows.map(([label, value], i) => <li key={i}><span>{label}</span><span>{money(value || 0)}</span></li>)}
            <li className="cx-sum-total"><span>Total</span><Money value={totals.total} /></li>
          </ul>
          {totals.total > 0 && (
            <>
              <h3>Payment schedule</h3>
              <ul className="cx-sum">
                {totals.schedule.map((r, i) => <li key={i}><span>{r.label}<em>{r.percent}%</em></span><span>{money(r.amount)}</span></li>)}
              </ul>
              <p className="cx-muted">{totals.termsText}</p>
            </>
          )}
        </>
      )}
      {doc.assumptions.length > 0 && <details className="cx-more"><summary>Assumptions</summary><ol>{doc.assumptions.map((t, i) => <li key={i}>{t}</li>)}</ol></details>}
      {doc.exclusions.length > 0 && <details className="cx-more"><summary>What is not included</summary><ol>{doc.exclusions.map((t, i) => <li key={i}>{t}</li>)}</ol></details>}
      {doc.company.warranty && !doc.signed && <details className="cx-more"><summary>Warranty</summary><p>{doc.company.warranty}</p></details>}
    </Section>
  );
}

function Timeline({ doc, step, totals }) {
  const length = durationLabel(totals.durationDays);
  return (
    <Section id="timeline" kicker={step('timeline')} title="Timeline">
      <p className="cx-lead">{length ? `${length} on site. ` : ''}Your start date is confirmed after signing.</p>
      {doc.timeline.length > 0 && (
        <ol className="cx-steps">
          {doc.timeline.map((t, i) => <li key={i}><strong>{t.label}</strong>{t.detail && <span>{t.detail}</span>}</li>)}
        </ol>
      )}
    </Section>
  );
}

// nextSteps: the approval and signing area, supplied by the page.
export default function EstimateView({ doc, picks, readOnly = false, nextSteps, onOpen, lineExtra, itemExtra, bookingSlot, afterProject }) {
  const totals = summarize(doc, picks);
  const nav = [
    ['project', 'Project'],
    (doc.baseLines.length || doc.materials.length || doc.generalConditions) && ['work', 'The work'],
    doc.choices.length && ['choices', 'Choices'],
    doc.options.length && ['options', 'Options'],
    ['investment', 'Investment'],
    ['timeline', 'Timeline'],
    ['next', 'Next steps'],
  ].filter(Boolean);
  const step = id => `Step ${nav.findIndex(n => n[0] === id) + 1}`;
  const live = doc.open && (doc.choices.length > 0 || doc.options.length > 0);

  return (
    <>
      <div className="cx-hero">
        <p className="cx-kicker">{doc.proposalName ? `Estimate: ${doc.proposalName}` : 'Your estimate'}</p>
        <h1>{doc.title}</h1>
        <p>{doc.client.firstName}, here is everything in one place.</p>
      </div>
      <nav className="cx-nav cx-noprint" aria-label="Estimate sections">
        {nav.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
      </nav>
      <ValidNotice doc={doc} bookingSlot={bookingSlot} />
      <YourProject doc={doc} step={step} />
      {afterProject}
      <WhatWeDo doc={doc} step={step} onOpen={onOpen} lineExtra={lineExtra} />
      <Choices doc={doc} step={step} picks={picks} readOnly={readOnly} onOpen={onOpen} lineExtra={lineExtra} itemExtra={itemExtra} />
      <Options doc={doc} step={step} picks={picks} readOnly={readOnly} onOpen={onOpen} lineExtra={lineExtra} itemExtra={itemExtra} />
      <Investment doc={doc} step={step} totals={totals} />
      <Timeline doc={doc} step={step} totals={totals} />
      <Section id="next" kicker={step('next')} title="Next steps">
        {nextSteps}
      </Section>
      {picks.error && <div className="cx-notice cx-notice-warn" role="alert">{picks.error}</div>}
      {live && doc.priced && (
        <div className="cx-bar cx-noprint">
          <div className="cx-wrap cx-bar-row" aria-live="polite">
            <span>{totals.needsChoice ? 'Pick a Choice' : 'Your total'}<Money value={totals.total} className="cx-bar-total" /></span>
            <a className="cx-btn cx-btn-primary" href="#next">Review and continue</a>
          </div>
        </div>
      )}
    </>
  );
}
