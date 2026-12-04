'use client';
// The customer proposal: a letter, then one decision. No cards. Structure comes
// from type, ruled section heads and hairline rows (see proposal-redesign-spec).
// The math is summarize() in lib/estimateDocument.js and is not repeated here.
import { useMemo, useState } from 'react';
import { summarize, compareChoices, offersFor } from '../../lib/estimateDocument';
import { durationLabel } from '../../lib/estimateModel';
import { cleanTitle, hasDock, ctaLabel, includedNames, paragraphs } from '../../lib/proposalLetter';
import { ABOUT, processSteps } from '../../lib/pdf/intro';
import { glance } from '../../lib/pagedEstimate';
import { Money, Photo, money, videoEmbed } from './parts';

export function Head({ id, title, hint, children }) {
  return (
    <div className="cp-head">
      <h2 id={`${id}-title`}>{title}</h2>
      {(hint || children) && <span className="cp-hint">{hint}{hint && children ? ' · ' : ''}{children}</span>}
    </div>
  );
}

export function Status({ doc, bookingSlot }) {
  if (doc.signed || doc.submitted || !doc.validUntilLabel) return null;
  const expired = doc.daysLeft !== null && doc.daysLeft < 0;
  const soon = !expired && doc.daysLeft !== null && doc.daysLeft <= 7;
  if (!expired && !soon) return null;
  const text = expired
    ? `This estimate was valid through ${doc.validUntilLabel}. Contact us and we will confirm pricing before you decide.`
    : doc.daysLeft === 0 ? 'This estimate is valid through today.'
      : `This estimate is valid for ${doc.daysLeft} more day${doc.daysLeft === 1 ? '' : 's'}, through ${doc.validUntilLabel}.`;
  return <div className={`cp-status${expired ? ' is-expired' : ''}`} role="status"><p>{text}</p>{bookingSlot}</div>;
}

function Intro({ doc, title, afterProject }) {
  const { preparer, client } = doc;
  const embed = doc.videoUrl ? videoEmbed(doc.videoUrl) : null;
  const prepared = [client.name && `Prepared for ${client.name}`, doc.projectAddress].filter(Boolean).join(' · ');
  return (
    <header className="cp-intro">
      <p className="cp-kicker">{doc.proposalName ? `Your estimate · ${doc.proposalName}` : 'Your estimate'}</p>
      <h1>{title}</h1>
      {prepared && <p className="cp-prepared">{prepared}</p>}
      <div className="cp-letter">
        <p>{client.firstName},</p>
        {paragraphs(doc.summary).map((p, i) => <p key={i}>{p}</p>)}
        {doc.recommendation && <p>{doc.recommendation}</p>}
        <div className="cp-sign">
          {preparer?.photoUrl && <img className="cx-face" src={preparer.photoUrl} alt={preparer.name} />}
          <p>{preparer?.name && <strong>{preparer.name}</strong>}<span>McLoud Construction</span></p>
        </div>
      </div>
      {afterProject}
      {doc.videoUrl && (embed
        ? <div className="cx-video cx-noprint"><iframe src={embed} title="Welcome video" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
        : <p className="cx-noprint"><a className="cx-link" href={doc.videoUrl} target="_blank" rel="noopener noreferrer">Watch a short welcome video</a></p>)}
    </header>
  );
}

// Who we are and what happens from here, above the picks. The same words as the
// first page of the PDF. Left off once the contract is signed.
function About({ doc }) {
  if (doc.signed) return null;
  return (
    <>
      <section className="cp-about cp-keep" aria-labelledby="about-title">
        <Head id="about" title={`About ${ABOUT.name}`} />
        <div className="cp-about-grid">
          <div>
            <p className="cp-about-line">{ABOUT.headline}</p>
            <p>{ABOUT.body}</p>
          </div>
          <ul className="cp-about-points">
            {ABOUT.points.map(([title, body]) => <li key={title}><strong>{title}</strong><span>{body}</span></li>)}
          </ul>
        </div>
      </section>
      <section className="cp-how" aria-labelledby="how-title">
        <Head id="how" title="How it works" hint="From this estimate to finished work" />
        <ol>
          {processSteps(doc).map(([title, body], i) => <li key={title}><span className="cp-wk" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span><strong>{title}</strong><p>{body}</p></li>)}
        </ol>
      </section>
    </>
  );
}

// The quick facts beside the letter on a wide screen. No prices.
function Facts({ doc }) {
  const rows = glance(doc, durationLabel(summarize(doc, doc.selection).durationDays),
    c => durationLabel(summarize(doc, { choiceId: c.id }).durationDays));
  if (!rows.length) return null;
  return (
    <aside className="cp-facts cx-noprint" aria-labelledby="facts-title">
      <Head id="facts" title="The project at a glance" />
      <dl>
        {rows.map(r => (
          <div key={r.key}>
            <dt>{r.key}</dt>
            <dd>
              {r.list ? <ul>{r.list.map((t, i) => <li key={i}>{t}</li>)}{r.more > 0 && <li>and {r.more} more</li>}</ul> : r.text}
              {r.note && <small>{r.note.charAt(0).toUpperCase() + r.note.slice(1)}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

// What the price covers when there is a base scope: a quiet list, in the open.
function TheWork({ doc }) {
  if (!doc.baseLines.length && !doc.materials.length) return null;
  return (
    <section id="work" aria-labelledby="work-title">
      <Head id="work" title={doc.choices.length || doc.options.length ? 'Included in every plan' : 'What we will do'} />
      {doc.baseLines.length > 0 && (
        <ul className="cp-work">
          {doc.baseLines.map((l, i) => (
            <li key={l.id || i}>
              <span className="cp-work-text"><strong>{l.text}</strong>{l.detail && <span>{l.detail}</span>}</span>
              {l.amount !== null && <span className="cp-mono">{money(l.amount)}</span>}
              {(l.photos.length > 0 || l.swatches.length > 0) && (
                <div className="cx-photos cp-work-media">
                  {l.photos.map((p, k) => <Photo key={`p${k}`} url={p.url} caption={p.caption || 'Before'} />)}
                  {l.swatches.map((p, k) => <Photo key={`s${k}`} url={p.url} caption={p.caption} small />)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {doc.materials.length > 0 && <div className="cx-photos cp-work-media">{doc.materials.map((m, i) => <Photo key={i} url={m.url} caption={m.description} small />)}</div>}
    </section>
  );
}

function Compare({ doc }) {
  const rows = useMemo(() => compareChoices(doc).filter(r => !r.same), [doc]);
  const totals = doc.choices.map(c => summarize(doc, { choiceId: c.id }));
  return (
    <div className="cx-scroll">
      <table className="cp-table">
        <caption>Only the differences are listed.</caption>
        <thead><tr><th scope="col"><span className="cx-sr">Item</span></th>{doc.choices.map(c => <th scope="col" key={c.id}>{c.tag}</th>)}</tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell, i) => <td key={i} className={cell ? '' : 'cx-no'}>{!cell ? 'Not included' : cell === row.label ? 'Included' : cell}</td>)}
            </tr>
          ))}
          <tr className="cp-table-total"><th scope="row">Price</th>{totals.map((t, i) => <td key={i}>{money(t.total)}</td>)}</tr>
          {totals.some(t => t.deposit > 0) && <tr><th scope="row">Due at approval</th>{totals.map((t, i) => <td key={i}>{money(t.deposit)}</td>)}</tr>}
          {totals.some(t => t.durationDays) && <tr><th scope="row">Time on site</th>{totals.map((t, i) => <td key={i}>{durationLabel(t.durationDays) || 'To be confirmed'}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

// The whole row is the control: a native radio or checkbox sits inside a label.
export function Row({ kind, on, disabled, name, onChange, tag, badge, title, price, children, media, after, track, premium = false }) {
  return (
    <div className={`cp-choice${on ? ' is-on' : ''}${premium ? ' cp-premium' : ''}`} {...(track ? { 'data-choice-id': track.id, 'data-choice-label': track.label } : {})}>
      <label className="cp-pick">
        <input className="cp-input" type={kind} name={name} checked={on} disabled={disabled} onChange={onChange} />
        <span className={`cp-mark cp-mark-${kind}`} aria-hidden="true" />
        <span className="cp-body">
          <span className="cp-top">
            {tag ? <span className="cp-tag">{tag}{badge && <em>{badge}</em>}</span> : <span className="cp-title">{title}</span>}
            <span className="cp-price">{price}</span>
          </span>
          {tag && <span className="cp-title">{title}</span>}
          {children}
        </span>
      </label>
      {after}
      {media}
    </div>
  );
}

// Open on a wide screen and on paper. On a phone it folds away so the Choices
// and the total stay close together.
const Included = ({ lines }) => {
  const names = includedNames(lines);
  return names.length ? <span className="cp-incl cp-incl-wide"><strong>Included.</strong> {names.join(' · ')}</span> : null;
};

const IncludedFold = ({ lines }) => {
  const names = includedNames(lines);
  return names.length ? (
    <details className="cp-incl-fold cx-noprint">
      <summary>What is included ({names.length})</summary>
      <p className="cp-incl">{names.join(' · ')}</p>
    </details>
  ) : null;
};

export const mediaFor = lines => {
  const items = (lines || []).flatMap(l => [...l.photos.map(p => ({ ...p, small: false })), ...l.swatches.map(p => ({ ...p, small: true }))]);
  return items.length ? <div className="cx-photos cp-work-media">{items.map((p, i) => <Photo key={i} url={p.url} caption={p.caption} small={p.small} />)}</div> : null;
};

function Choices({ doc, picks, readOnly, onOpen }) {
  const [comparing, setComparing] = useState(false);
  if (!doc.choices.length) return null;
  return (
    <section id="choices" aria-labelledby="choices-title">
      <Head id="choices" title="Your choice" hint="Pick one">
        {doc.choices.length > 1 && (
          <button type="button" className="cp-quiet cx-noprint" aria-expanded={comparing}
            onClick={() => { setComparing(v => !v); if (!comparing) onOpen?.({ id: 'compare', text: 'Compare Choices', kind: 'compare' }); }}>
            {comparing ? 'Hide comparison' : 'Compare'}
          </button>
        )}
      </Head>
      <div role="radiogroup" aria-label="Your choice">
        {doc.choices.map(c => {
          const totals = summarize(doc, { choiceId: c.id });
          const length = durationLabel(totals.durationDays);
          return (
            <Row key={c.id} kind="radio" name="choice" on={picks.choiceId === c.id} disabled={readOnly || !!picks.busy}
              onChange={() => { picks.pickChoice(c.id); onOpen?.({ id: c.id, text: c.tag, kind: 'choice' }); }}
              tag={c.tag} badge={c.recommended ? 'Recommended' : ''} title={c.name || c.tag} price={money(totals.total)}
              track={{ id: c.id, label: c.tag }} after={<IncludedFold lines={c.lines} />} media={mediaFor(c.lines)}>
              {(c.description || length) && <span className="cp-desc">{c.description}{c.description && length ? ' ' : ''}{length && `${length} on site.`}</span>}
              <Included lines={c.lines} />
            </Row>
          );
        })}
      </div>
      {comparing && <div className="cp-compare"><Compare doc={doc} /></div>}
    </section>
  );
}

// An add-on to a home project is shown as an upgrade. Options that are the work
// itself, and commercial alternates, stay plain rows.
export const isUpgrade = doc => doc.projectType !== 'commercial' && (doc.baseLines.length > 0 || doc.choices.length > 0);
export const upgradeHead = doc => (doc.options.length > 1 ? 'Premium upgrades' : 'Premium upgrade');
export const upgradeTag = on => <><span aria-hidden="true">&#10022; </span>{on ? 'Upgrade added' : 'Upgrade your space'}</>;

function Options({ doc, picks, readOnly, onOpen }) {
  if (!doc.options.length) return null;
  const withBase = doc.baseLines.length > 0 || doc.choices.length > 0;
  const upgrade = isUpgrade(doc);
  const heading = upgrade ? upgradeHead(doc) : withBase ? 'Add if you want' : 'Your options';
  return (
    <section id="options" aria-labelledby="options-title">
      <Head id="options" title={heading} hint={upgrade ? 'Optional' : ''} />
      <p className="cp-sub">{withBase ? 'Select any. Your total updates as you go.' : 'Select any that you want. Your total updates as you go.'}</p>
      <div role="group" aria-label={heading}>
        {doc.options.map(o => {
          const length = durationLabel(o.durationDays);
          return (
            <Row key={o.id} kind="checkbox" name={`option-${o.id}`} on={picks.optionIds.includes(o.id)}
              disabled={readOnly || picks.busy === o.id || picks.busy === 'submit'}
              onChange={e => { picks.toggleOption(o.id, e.target.checked); if (e.target.checked) onOpen?.({ id: o.id, text: o.label, kind: 'option' }); }}
              premium={upgrade} tag={upgrade ? upgradeTag(picks.optionIds.includes(o.id)) : ''} title={o.label} price={`+${money(o.price || 0)}`} after={<IncludedFold lines={o.lines} />} media={mediaFor(o.lines)}>
              {(o.description || length) && <span className="cp-desc">{o.description}{o.description && length ? ' ' : ''}{length}</span>}
              <Included lines={o.lines} />
            </Row>
          );
        })}
      </div>
    </section>
  );
}

// paged: the page by page view names the Choice and the payment split.
// Several scopes: each reads like a Choice does, and any or all can be picked.
// A scope with more than one way of doing it takes one of them.
export function ScopePicks({ doc, picks, readOnly, onOpen, compact = false }) {
  const byId = new Map(doc.options.map(o => [o.id, o]));
  const on = id => picks.optionIds.includes(id);
  const anyScope = doc.options.some(o => o.role === 'choice' && on(o.id));
  const project = doc.options.filter(o => !o.scopeId);
  const toggle = (o, include) => { picks.toggleOption(o.id, include); if (include) onOpen?.({ id: o.id, text: o.label, kind: 'option' }); };
  const row = (o, { kind, title, tag = '', price, description, waiting = '' }) => {
    const length = durationLabel(o.durationDays);
    return (
      <Row key={o.id} kind={kind} name={kind === 'radio' ? `scope-${o.scopeId}` : `option-${o.id}`} on={on(o.id)}
        disabled={readOnly || !!waiting || picks.busy === o.id || picks.busy === 'submit'}
        onChange={e => toggle(o, kind === 'radio' ? true : e.target.checked)}
        tag={tag} title={title} price={price} track={{ id: o.id, label: o.label }}
        after={compact ? null : <IncludedFold lines={o.lines} />} media={compact ? null : mediaFor(o.lines)}>
        {(description || length || waiting) && <span className="cp-desc">{description}{description && length ? ' ' : ''}{length && `${length} on site.`}{waiting && <em> {waiting}</em>}</span>}
        {!compact && <Included lines={o.lines} />}
      </Row>
    );
  };
  const addOn = (o, waiting) => row(o, { kind: 'checkbox', tag: 'Add-on', title: o.name, price: `+${money(o.price || 0)}`, description: o.description, waiting });
  return (
    <section id={compact ? undefined : 'scopes'} aria-label="Your scopes">
      {!compact && <Head id="scopes" title="Your project" hint="Pick any or all" />}
      {!readOnly && offersFor(doc, summarize(doc, picks)).map(o => <p key={o.id} className="cp-offer">{o.text}.</p>)}
      {doc.scopes.map(scope => {
        const ways = scope.choiceIds.map(id => byId.get(id)).filter(Boolean);
        const addons = scope.addonIds.map(id => byId.get(id)).filter(Boolean);
        const picked = ways.find(w => on(w.id));
        const many = ways.length > 1;
        return (
          <div key={scope.id} className="cp-scope">
            {many && (
              <div className="cp-head">
                <h3>{scope.name}</h3>
                <span className="cp-hint">Pick one{picked && !readOnly ? ' · ' : ''}{picked && !readOnly && <button type="button" className="cp-quiet cx-noprint" disabled={!!picks.busy} onClick={() => toggle(picked, false)}>Leave out</button>}</span>
              </div>
            )}
            <div role={many ? 'radiogroup' : 'group'} aria-label={scope.name}>
              {ways.map(o => row(o, many
                ? { kind: 'radio', title: o.name, price: money(o.price || 0), description: o.description }
                : { kind: 'checkbox', title: scope.name, price: money(o.price || 0), description: o.description || scope.description }))}
              {addons.map(o => addOn(o, !picked && !readOnly ? `Add ${scope.name} first.` : ''))}
            </div>
          </div>
        );
      })}
      {project.length > 0 && (
        <div className="cp-scope">
          <div className="cp-head"><h3>Add to the whole project</h3><span className="cp-hint">Optional</span></div>
          <div role="group" aria-label="Add to the whole project">{project.map(o => row(o, { kind: 'checkbox', tag: 'Add-on', title: o.label, price: `+${money(o.price || 0)}`, description: o.description, waiting: !anyScope && !readOnly ? 'Pick a scope first.' : '' }))}</div>
        </div>
      )}
    </section>
  );
}

export function Savings({ totals }) {
  return totals.bundles.map(b => <li key={b.id} className="cp-saved"><span>{b.label}<span className="cp-subline">Bundle savings</span></span><span className="cp-mono">{money(b.amount)} off</span></li>);
}

export function Investment({ doc, totals, id = 'investment', paged = false }) {
  const rows = [];
  const named = c => (paged && c.name && c.name !== c.tag ? `${c.tag} · ${c.name}` : c.name || c.tag);
  if (totals.choice) rows.push([named(totals.choice), totals.choice.price]);
  else if (!doc.choices.length && (totals.base > 0 || doc.baseLines.length)) rows.push([doc.options.length ? (doc.projectType === 'commercial' ? 'Base bid' : 'Base scope') : 'Project total', totals.base]);
  const gc = totals.general;
  const gcNames = gc ? includedNames(gc.lines) : [];
  // Only worth printing when the three rows below do not already say it.
  const termsExtra = totals.termsText && !totals.schedule.length;
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <Head id={id} title="Your investment" hint={paged && totals.choice ? totals.choice.tag : ''} />
      {!doc.priced ? <p className="cp-sub">Your price is being finalized.</p> : (
        <>
          {totals.needsChoice && <p className="cp-sub">{totals.needsScope ? 'Pick at least one scope to see your total.' : 'Choose one of the Choices above to see your total.'}</p>}
          <ul className="cp-led">
            {rows.map(([label, value], i) => <li key={i}><span>{label}</span><span className="cp-mono">{money(value || 0)}</span></li>)}
            {totals.generalConditionsApplies && gc && (
              <li>
                <span>{gc.label}<span className="cp-subline">{gc.perChoice ? `For ${paged ? 'this Choice' : gc.choiceTag}` : 'Once for the whole project'}{gcNames.length ? ` · ${gcNames.join(' · ')}` : gc.description ? ` · ${gc.description}` : ''}</span></span>
                <span className="cp-mono">{money(totals.generalConditions)}</span>
              </li>
            )}
            {totals.selected.map(o => <li key={o.id}><span>{o.label}</span><span className="cp-mono">{money(o.price || 0)}</span></li>)}
            <Savings totals={totals} />
            <li className="cp-total"><span>Total</span><Money value={totals.total} className="cp-mono" /></li>
          </ul>
          {totals.total > 0 && totals.schedule.length > 0 && (
            <div className="cp-keep">
              {paged ? <div className="cp-head ep-pay-head"><h3>Payment schedule</h3><span className="cp-hint">{totals.schedule.map(r => r.percent).join(' / ')}</span></div> : <h3>Payment schedule</h3>}
              <ul className="cp-led">
                {totals.schedule.map((r, i) => <li key={i}><span>{r.label}<em>{r.percent}%</em></span><span className="cp-mono">{money(r.amount)}</span></li>)}
              </ul>
            </div>
          )}
          {termsExtra && <p className="cp-sub">{totals.termsText}</p>}
        </>
      )}
    </section>
  );
}

function Weeks({ doc, totals }) {
  const length = durationLabel(totals.durationDays);
  if (!length && !doc.timeline.length) return null;
  return (
    <section id="timeline" aria-labelledby="timeline-title">
      <Head id="timeline" title={length ? `${length} on site` : 'Timeline'} />
      <p className="cp-sub">Your start date is confirmed after you sign the contract.</p>
      {doc.timeline.length > 0 && (
        <ol className="cp-weeks">
          {doc.timeline.map((t, i) => <li key={i}><span className="cp-wk">{t.label}</span><span>{t.detail}</span></li>)}
        </ol>
      )}
    </section>
  );
}

export function FinePrint({ doc }) {
  const warranty = !doc.signed && doc.company.warranty;
  if (!doc.assumptions.length && !doc.exclusions.length && !warranty) return null;
  return (
    <section id="fine-print" className="cp-keep" aria-labelledby="fine-print-title">
      <Head id="fine-print" title="The fine print" />
      {doc.assumptions.length > 0 && <><h3 className="cp-eyebrow">Assumptions</h3><ul className="cp-fine">{doc.assumptions.map((t, i) => <li key={i}>{t}</li>)}</ul></>}
      {doc.exclusions.length > 0 && <><h3 className="cp-eyebrow">What is not included</h3><ul className="cp-fine">{doc.exclusions.map((t, i) => <li key={i}>{t}</li>)}</ul></>}
      {warranty && <><h3 className="cp-eyebrow">Warranty</h3><p className="cp-fine-text">{doc.company.warranty}</p></>}
    </section>
  );
}

function Dock({ doc, totals, cta }) {
  const waiting = totals.needsChoice;
  const label = cta ? ctaLabel(cta.mode, totals.choice) : '';
  const href = cta?.href || '#next';
  return (
    <div className="cp-dock cx-noprint">
      <div className="cx-wrap cp-dock-row">
        <div className="cp-dock-total" aria-live="polite">
          {waiting ? <span className="cp-dock-label">{totals.needsScope ? 'Pick a scope' : 'Pick a Choice'}</span> : (
            <>
              <span className="cp-dock-label">Your total</span>
              <Money value={totals.total} className="cp-dock-amount" />
            </>
          )}
        </div>
        {!waiting && totals.deposit > 0 && <span className="cp-dock-dep"><span className="cp-dock-long">Deposit due at approval </span><span className="cp-dock-short">Deposit </span><strong>{money(totals.deposit)}</strong></span>}
        {cta && (cta.render
          ? cta.render({ label, disabled: waiting, href })
          : waiting ? <button type="button" className="cp-go" disabled>{label}</button> : <a className="cp-go" href={href}>{label}</a>)}
      </div>
    </div>
  );
}

// nextSteps: the approval and signing area, supplied by the page.
// ask: the single "Ask a question" node. cta: { mode, href, render } or null for
// a read only view (a family link, an expired estimate).
export default function EstimateView({ doc, picks, readOnly = false, nextSteps, onOpen, bookingSlot, afterProject, ask, cta = { mode: 'approve' } }) {
  const totals = summarize(doc, picks);
  const dock = hasDock(doc, readOnly);
  return (
    <div className="cp">
      <Status doc={doc} bookingSlot={bookingSlot} />
      <div className="cp-open">
        <Intro doc={doc} title={cleanTitle(doc.title)} afterProject={afterProject} />
        <Facts doc={doc} />
      </div>
      <About doc={doc} />
      <TheWork doc={doc} />
      {/* On a wide screen the picks and the money sit side by side, so every
          price is in one view. */}
      <div className={doc.choices.length || doc.options.length ? 'cp-deal' : undefined}>
        {(doc.choices.length > 0 || doc.options.length > 0) && (
          <div className="cp-deal-picks">
            {doc.scopes ? <ScopePicks doc={doc} picks={picks} readOnly={readOnly} onOpen={onOpen} /> : (
              <>
                <Choices doc={doc} picks={picks} readOnly={readOnly} onOpen={onOpen} />
                <Options doc={doc} picks={picks} readOnly={readOnly} onOpen={onOpen} />
              </>
            )}
          </div>
        )}
        <div className="cp-deal-sum"><Investment doc={doc} totals={totals} /></div>
      </div>
      <Weeks doc={doc} totals={totals} />
      <section id="next" aria-labelledby="next-title" className="cp-next">
        <Head id="next" title="What happens next" />
        <div className="cp-next-body">{nextSteps}</div>
        {ask}
      </section>
      <FinePrint doc={doc} />
      {picks.error && <div className="cp-status is-expired" role="alert"><p>{picks.error}</p></div>}
      {dock && <Dock doc={doc} totals={totals} cta={cta} />}
    </div>
  );
}
