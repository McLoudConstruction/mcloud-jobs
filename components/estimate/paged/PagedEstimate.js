'use client';
// The same estimate, read one page at a time. The pages sit side by side and a
// progress bar that is always on screen fills as they move across. It takes what EstimateView takes, uses the same rows and
// the same summarize(), and hands the last step to the same approval and
// signing area, so nothing about how an estimate is agreed changes here.
import '../estimate.css';
import '../letter.css';
import './paged.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { summarize } from '../../../lib/estimateDocument';
import { durationLabel } from '../../../lib/estimateModel';
import { cleanTitle, ctaLabel, hasDock, includedNames, paragraphs } from '../../../lib/proposalLetter';
import { differences, glance, hasTimeSection, optionAllowance, pagedSections } from '../../../lib/pagedEstimate';
import { WORDMARK } from '../../../lib/brand/tokens';
import { COMPANY_DEFAULTS, legalLine } from '../../../lib/companyProfile';
import { ABOUT, processSteps } from '../../../lib/pdf/intro';
import { Lines, Money, money, videoEmbed } from '../parts';
import { FinePrint, Investment, Row, Status, isUpgrade, mediaFor, upgradeHead, upgradeTag, ScopePicks, Savings } from '../EstimateView';
import usePagedScroll from './usePagedScroll';
import Sheet from './Sheet';
import Fit from './Fit';

const useSafeLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const TIERS = ['', 'tight', 'compact'];

function useNarrow() {
  const query = '(max-width: 899px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setNarrow(m.matches);
    change();
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, []);
  return narrow;
}

const Title = ({ children, level: H = 'h2', hint, warn }) => (
  <div className="ep-title"><H tabIndex={-1} data-heading>{children}</H>{(warn || hint) && <span className={`cp-hint${warn ? ' is-warn' : ''}`}>{warn || hint}</span>}</div>
);

function validity(doc) {
  if (doc.signed || doc.submitted || !doc.validUntilLabel || doc.daysLeft === null) return '';
  if (doc.daysLeft < 0) return `Expired ${doc.validUntilLabel}`;
  return doc.daysLeft <= 7 ? `Valid through ${doc.validUntilLabel}` : '';
}

function Glance({ doc, open }) {
  const rows = glance(doc, durationLabel(summarize(doc, doc.selection).durationDays),
    c => durationLabel(summarize(doc, { choiceId: c.id }).durationDays));
  const weeks = doc.timeline.slice(0, 3);
  if (!rows.length && !weeks.length) return null;
  return (
    <div className="ep-glance">
      {rows.length > 0 && (
        <>
          <div className="cp-head"><h3>The project at a glance</h3></div>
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
        </>
      )}
      {weeks.length > 0 && (
        <div className="ep-strip">
          {weeks.map((t, i) => <div key={i}><span className="cp-wk">{t.label}</span><p>{t.detail}</p></div>)}
        </div>
      )}
      {doc.timeline.length > 3 && <button type="button" className="ep-link" onClick={() => open('timeline')}>See the full timeline</button>}
    </div>
  );
}

// The first page: who we are and what happens from here. The same words as the
// first page of the PDF.
function Welcome({ doc }) {
  return (
    <div className="ep-inner ep-about">
      <div className="ep-about-top">
        <div>
          <p className="cp-kicker">About {ABOUT.name}</p>
          <Title level="h1">{ABOUT.headline}</Title>
          <p className="ep-about-body">{ABOUT.body}</p>
        </div>
        <ul className="cp-about-points">
          {ABOUT.points.map(([title, body]) => <li key={title}><strong>{title}</strong><span>{body}</span></li>)}
        </ul>
      </div>
      <section className="cp-how ep-how" aria-label="How it works">
        <div className="cp-head"><h3>How it works</h3><span className="cp-hint">From this estimate to finished work</span></div>
        <ol>
          {processSteps(doc).map(([title, body], i) => <li key={title}><span className="cp-wk" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span><strong>{title}</strong><p>{body}</p></li>)}
        </ol>
      </section>
    </div>
  );
}

function Overview({ doc, bookingSlot, afterProject, open }) {
  const { preparer, client } = doc;
  const prepared = [client.name && `Prepared for ${client.name}`, doc.projectAddress].filter(Boolean).join(' · ');
  const letter = [`${client.firstName},`, ...paragraphs(doc.summary), doc.recommendation].filter(Boolean);
  return (
    <div className="ep-inner ep-over">
      <div className="ep-over-main">
        <p className="cp-kicker">{doc.proposalName ? `Your estimate · ${doc.proposalName}` : 'Your estimate'}</p>
        <Title level={doc.signed ? 'h1' : 'h2'}>{cleanTitle(doc.title)}</Title>
        {prepared && <p className="cp-prepared">{prepared}</p>}
        <Status doc={doc} bookingSlot={bookingSlot} />
        {afterProject}
        <Fit prose className="ep-letter cp-letter" more="Read the full letter" onMore={() => open('letter')}>
          {letter.map((p, i) => <p key={i}>{p}</p>)}
        </Fit>
        <div className="ep-sign-row">
          <div className="cp-sign">
            {preparer?.photoUrl && <img className="cx-face" src={preparer.photoUrl} alt={preparer.name} />}
            <p>{preparer?.name && <strong>{preparer.name}</strong>}<span>McLoud Construction</span></p>
          </div>
          {doc.videoUrl && <button type="button" className="ep-link" onClick={() => open('video')}>Watch a short welcome video</button>}
        </div>
      </div>
      <Glance doc={doc} open={open} />
    </div>
  );
}

function Price({ doc, picks, readOnly, onOpen, totals, open }) {
  const many = doc.choices.length > 0 || doc.options.length > 0;
  const withBase = doc.baseLines.length > 0 || doc.choices.length > 0;
  const upgrade = isUpgrade(doc);
  const optionsName = upgrade ? upgradeHead(doc) : withBase ? 'Add if you want' : 'Your options';
  const length = durationLabel(totals.durationDays);
  const first = doc.choices[0] ? summarize(doc, { choiceId: doc.choices[0].id }).total : 0;
  return (
    <div className="ep-inner" data-price>
      <Title warn={validity(doc)} hint={readOnly ? '' : doc.scopes ? 'Pick any or all. Your total updates as you go.' : doc.choices.length ? 'Pick one. Your total updates as you choose.' : ''}>Your price</Title>
      <div className={many ? 'ep-price' : 'ep-price ep-narrow'}>
        {many && (
          <div>
            {doc.choices.length > 0 && (
              <section aria-label="Your choice">
                <div className="cp-head"><h3>Choose one</h3><button type="button" className="ep-link" onClick={() => open('work')}>What&rsquo;s included &rsaquo;</button></div>
                <div role="radiogroup" aria-label="Your choice">
                  {doc.choices.map((c, i) => {
                    const t = summarize(doc, { choiceId: c.id });
                    const time = durationLabel(t.durationDays);
                    // Options are left out of the difference so it compares Choices only.
                    const less = i > 0 && first - t.total;
                    return (
                      <Row key={c.id} kind="radio" name="choice" on={picks.choiceId === c.id} disabled={readOnly || !!picks.busy}
                        onChange={() => { picks.pickChoice(c.id); onOpen?.({ id: c.id, text: c.tag, kind: 'choice' }); }}
                        track={{ id: c.id, label: c.tag }} tag={c.tag} badge={c.recommended ? 'Recommended' : ''} title={c.name || c.tag}
                        price={<>{money(t.total)}{less ? <small className="ep-less">{money(Math.abs(less))} {less > 0 ? 'less' : 'more'} than {doc.choices[0].tag.replace(/^Choice\s+/, '')}</small> : null}</>}>
                        {(c.description || time) && <span className="cp-desc">{c.description && <span className="ep-long">{c.description} </span>}{time && <strong>{time} on site.</strong>}</span>}
                      </Row>
                    );
                  })}
                </div>
              </section>
            )}
            {doc.scopes && (
              <section aria-label="Your scopes">
                <div className="cp-head"><h3>Pick your scopes</h3><button type="button" className="ep-link" onClick={() => open('work')}>What&rsquo;s included &rsaquo;</button></div>
                <ScopePicks doc={doc} picks={picks} readOnly={readOnly} onOpen={onOpen} compact />
              </section>
            )}
            {!doc.scopes && doc.options.length > 0 && (
              <section aria-label={optionsName}>
                <div className="cp-head"><h3>{optionsName}</h3>{doc.choices.length ? <span className="cp-hint">Optional</span> : <button type="button" className="ep-link" onClick={() => open('work')}>What&rsquo;s included</button>}</div>
                <div role="group" aria-label={optionsName}>
                  {doc.options.map(o => (
                    <Row key={o.id} kind="checkbox" name={`option-${o.id}`} on={picks.optionIds.includes(o.id)}
                      disabled={readOnly || picks.busy === o.id || picks.busy === 'submit'}
                      onChange={e => { picks.toggleOption(o.id, e.target.checked); if (e.target.checked) onOpen?.({ id: o.id, text: o.label, kind: 'option' }); }}
                      premium={upgrade} tag={upgrade ? upgradeTag(picks.optionIds.includes(o.id)) : ''} title={o.label} price={`+${money(o.price || 0)}`}>
                      {o.description && <span className="cp-desc ep-long">{o.description}</span>}
                    </Row>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
        <div className="ep-sum">
          <Investment doc={doc} totals={totals} id="ep-investment" paged />
          {doc.priced && <button type="button" className="ep-link ep-breakdown" onClick={() => open('breakdown')}>See the breakdown</button>}
          {length && !doc.choices.length && <p className="cp-sub ep-long">{length} on site.</p>}
        </div>
      </div>
    </div>
  );
}

const capital = t => t.charAt(0).toUpperCase() + t.slice(1);

function Work({ doc, picks, open }) {
  const { different, same } = differences(doc);
  if (doc.choices.length > 1) {
    const on = c => (picks.choiceId === c.id ? ' is-on' : '');
    const line = (key, head, cells) => (
      <div className="ep-row" key={key}>
        <strong>{head}</strong>
        {cells.map((text, i) => (
          <span key={doc.choices[i].id} className={`ep-cell${on(doc.choices[i])}${text ? '' : ' is-none'}`}><em>{doc.choices[i].tag}</em>{text || 'Not included'}</span>
        ))}
      </div>
    );
    const all = (key, head, text) => <div className="ep-row ep-row-all" key={key}><strong>{head}</strong><span className="cp-incl">{text}</span></div>;
    const gc = doc.generalConditions && doc.choices.some(c => c.generalConditions)
      ? doc.choices.map(c => includedNames(c.generalConditions?.lines).join(', ') || c.generalConditions?.description || '') : null;
    const rows = [
      ...different.map(row => {
        const head = row.group ? capital(row.group) : row.label;
        return line(row.key, head, row.cells.map(cell => (cell && cell === head ? 'Included' : cell)));
      }),
      gc?.some(Boolean) && line('gc', doc.generalConditions.label, gc),
      same.length > 0 && all('same', doc.choices.length > 2 ? 'Same in every Choice' : 'Same in both', same.map(r => r.label).join(', ')),
      doc.baseLines.length > 0 && all('base', 'In every plan', includedNames(doc.baseLines).join(', ')),
    ].filter(Boolean);
    return (
      <div className="ep-inner ep-fill ep-compare" style={{ '--cols': doc.choices.length }}>
        <Title hint="Only the differences are listed.">What&rsquo;s included</Title>
        <div className="ep-row ep-row-head">
          <span />
          {doc.choices.map(c => <span key={c.id} className={`ep-cell${on(c)}`}><b>{c.tag}</b><span>{money(summarize(doc, { choiceId: c.id }).total)}</span></span>)}
        </div>
        <Fit always more="See everything included, with photos" onMore={() => open('work')}>
          {rows.length ? rows : <p className="cp-sub">The Choices include the same work.</p>}
        </Fit>
      </div>
    );
  }
  const lines = doc.baseLines.length ? doc.baseLines : doc.choices[0]?.lines || [];
  const groups = lines.length ? lines.map((l, i) => [l.id || i, l.text, l.detail]) : [
    ...doc.options.map(o => [o.id, o.label, includedNames(o.lines).join(', ') || o.description]),
    ...(doc.generalConditions ? [['gc', doc.generalConditions.label, includedNames(doc.generalConditions.lines).join(', ')]] : []),
  ];
  return (
    <div className="ep-inner ep-fill">
      <Title>{doc.choices.length ? 'What’s included' : 'What we will do'}</Title>
      <Fit always more="See everything included, with photos" onMore={() => open('work')} className="ep-lines">
        {groups.map(([key, text, detail]) => <div className="ep-line" key={key}><strong>{text}</strong>{detail && <span className="cp-incl">{detail}</span>}</div>)}
      </Fit>
    </div>
  );
}

// Everything included, in full, for the sheet.
function AllWork({ doc, onOpen }) {
  const blocks = [
    [doc.choices.length || doc.options.length ? 'Included in every plan' : 'What we will do', doc.baseLines, doc.materials.map(m => ({ url: m.url, caption: m.description }))],
    ...doc.choices.map(c => [`${c.tag}${c.name && c.name !== c.tag ? ` · ${c.name}` : ''}`, c.lines, []]),
    ...doc.options.map(o => [o.label, o.lines, []]),
    ...(doc.generalConditions && doc.choices.some(c => c.generalConditions)
      ? doc.choices.map(c => [`${doc.generalConditions.label} · ${c.tag}`, c.generalConditions?.lines || [], []])
      : doc.generalConditions ? [[doc.generalConditions.label, doc.generalConditions.lines, []]] : []),
  ].filter(([, lines, photos]) => lines.length || photos.length);
  if (!blocks.length) return <p>Details are in your Choices. Ask us anything.</p>;
  return blocks.map(([title, lines, photos], i) => (
    <section key={i}>
      <h3>{title}</h3>
      <Lines lines={lines} onOpen={onOpen} />
      {photos.length > 0 && mediaFor([{ photos: [], swatches: photos }])}
    </section>
  ));
}

// The fine print as rows, so that only whole ones are shown. A heading stays
// with its first entry.
function fineRows(doc) {
  const group = (title, items) => items.map((text, i) => (
    <div className="ep-finerow" key={`${title}${i}`}>
      {i === 0 && <h4 className="cp-eyebrow">{title}</h4>}
      <p>{text}</p>
    </div>
  ));
  return [
    ...group('Assumptions', doc.assumptions),
    ...group('What is not included', doc.exclusions),
    ...group('Warranty', !doc.signed && doc.company.warranty ? [doc.company.warranty] : []),
  ];
}

function Time({ doc, totals, open }) {
  const length = durationLabel(totals.durationDays);
  const fine = fineRows(doc);
  const weeks = doc.timeline.length > 0;
  return (
    <div className="ep-inner ep-fill">
      <Title hint={totals.choice ? `Showing ${totals.choice.tag}. Change it on Your price.` : ''}>Timeline &amp; terms</Title>
      <div className={`ep-two${weeks && fine.length ? '' : ' is-one'}`}>
        <div className="ep-col">
          <div className="cp-head"><h3>{length ? `${length} on site` : 'Timeline'}</h3><span className="cp-hint">No dates yet</span></div>
          {weeks && (
            <Fit more="See the full timeline" onMore={() => open('timeline')} className="cp-weeks">
              {doc.timeline.map((t, i) => <div className="ep-week" key={i}><span className="cp-wk">{t.label}</span><span>{t.detail}</span></div>)}
            </Fit>
          )}
          <p className="cp-sub">Your start date is confirmed after you sign the contract.</p>
        </div>
        {fine.length > 0 && (
          <div className="ep-col ep-col-fine">
            <div className="cp-head"><h3>The fine print</h3></div>
            <Fit more="Read all of the fine print" onMore={() => open('fine')}>{fine}</Fit>
          </div>
        )}
      </div>
      {fine.length > 0 && <button type="button" className="ep-link ep-fine" onClick={() => open('fine')}>Read the fine print: assumptions, what is not included, warranty</button>}
    </div>
  );
}

const LAST = { Approve: 'Approve your estimate', Sign: 'Sign your estimate', 'Next step': 'What happens next' };

function Next({ doc, picks, totals, readOnly, cta, nextSteps, ask, extra, go, priceAt, name }) {
  const button = cta && cta.mode !== 'approve' && hasDock(doc, readOnly);
  const label = button ? ctaLabel(cta.mode, totals.choice) : '';
  const href = cta?.href || '#';
  const company = { ...COMPANY_DEFAULTS, ...doc.company };
  const acting = name !== 'Next step';
  const due = totals.schedule.find(r => r.percent && totals.deposit > 0);
  return (
    <div className={`ep-inner ep-last${doc.priced ? '' : ' ep-narrow'}`}>
      {doc.priced && (
        <div>
          {acting && <p className="cp-kicker">Last step</p>}
          <Title>{LAST[name] || name}</Title>
          <div className="cp-head">
            <h3>{!acting ? 'Your estimate' : name === 'Sign' ? 'You are signing for' : 'You are approving'}</h3>
            {!readOnly && (doc.choices.length > 0 || doc.options.length > 0) && <button type="button" className="ep-link" onClick={() => go(priceAt, true)}>Change</button>}
          </div>
          <ul className="cp-led">
            {totals.choice && <li><span>{totals.choice.tag}{totals.choice.name && totals.choice.name !== totals.choice.tag ? ` · ${totals.choice.name}` : ''}</span><span className="cp-mono">{money(totals.choice.price || 0)}</span></li>}
            {!totals.choice && !doc.choices.length && totals.base > 0 && <li><span>{doc.options.length ? 'Base scope' : 'Project total'}</span><span className="cp-mono">{money(totals.base)}</span></li>}
            {totals.generalConditionsApplies && totals.general && <li><span>{totals.general.label}</span><span className="cp-mono">{money(totals.generalConditions)}</span></li>}
            {totals.selected.map(o => <li key={o.id}><span>{o.label}</span><span className="cp-mono">{money(o.price || 0)}</span></li>)}
            <Savings totals={totals} />
            {totals.needsChoice ? <li><span>Choose one of the Choices to see your total.</span><span /></li>
              : <li className="cp-total"><span>Total</span><Money value={totals.total} className="cp-mono" /></li>}
            {!totals.needsChoice && totals.deposit > 0 && <li><span>Deposit due at approval{due?.percent ? <em>{due.percent}%</em> : null}</span><span className="cp-mono">{money(totals.deposit)}</span></li>}
          </ul>
        </div>
      )}
      <div>
        {doc.priced ? <div className="cp-head"><h3>What happens next</h3></div> : <Title>What happens next</Title>}
        <div className="cp-next-body">{nextSteps}</div>
        <div className="ep-cta">
          {button && (cta.render ? cta.render({ label, disabled: totals.needsChoice, href })
            : totals.needsChoice ? <button type="button" className="cp-go" disabled>{label}</button> : <a className="cp-go" href={href}>{label}</a>)}
          {ask}
        </div>
        {extra}
        {picks.error && <div className="cp-status is-expired" role="alert"><p>{picks.error}</p></div>}
        <p className="ep-contact">{[company.brandName || COMPANY_DEFAULTS.brandName, company.phone, company.email].filter(Boolean).join(' · ')}<br />{legalLine(company)}</p>
      </div>
    </div>
  );
}

export default function PagedEstimate({
  doc, picks, readOnly = false, nextSteps, onOpen, bookingSlot, afterProject, ask, cta = { mode: 'approve' },
  extra = null, actions = null, back = null, onExit, onNoFit,
}) {
  const totals = summarize(doc, picks);
  const sections = useMemo(() => pagedSections(doc, { readOnly, cta }), [doc, readOnly, cta?.mode, !cta]); // eslint-disable-line react-hooks/exhaustive-deps
  const root = useRef(null);
  const stage = useRef(null);
  const [sheet, setSheet] = useState('');
  const narrow = useNarrow();
  const [initial] = useState(() => (typeof window === 'undefined' ? 0 : Math.max(0, sections.findIndex(s => `#${s.id}` === window.location.hash))));
  const { cur, acc, dragging, moved, go, step } = usePagedScroll({ count: sections.length, initial, rootRef: root, stageRef: stage, blocked: !!sheet });
  const section = sections[cur];
  const priceAt = sections.findIndex(s => s.id === 'price');
  const close = useCallback(() => setSheet(''), []);

  // The page behind never scrolls while this view is open.
  useEffect(() => {
    const el = document.documentElement;
    const before = el.style.overflow;
    el.style.overflow = 'hidden';
    return () => { el.style.overflow = before; };
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.hash = cur ? section.id : '';
    window.history.replaceState(window.history.state, '', url);
  }, [cur, section.id]);

  // After a button, key or progress segment, focus follows to the new heading.
  useEffect(() => {
    if (moved) stage.current?.children[cur]?.querySelector('[data-heading]')?.focus({ preventScroll: true });
  }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps

  // The price section has to fit. Try the roomy layout, then tighter ones, and
  // give up in favor of the one page letter only if none of them fit.
  const noFit = useRef(onNoFit);
  noFit.current = onNoFit;
  const optionKey = picks.optionIds.join();
  useSafeLayoutEffect(() => {
    let live = true;
    const measure = () => {
      const screen = stage.current?.querySelector('[data-screen="price"]');
      const inner = screen?.querySelector('[data-price]');
      if (!live || !inner || !screen.clientHeight) return;
      const style = getComputedStyle(screen);
      const room = screen.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const fits = TIERS.some(tier => {
        root.current.dataset.tier = tier;
        const row = tier === 'compact' ? 0 : inner.querySelector('.cp-led li')?.offsetHeight || 0;
        return inner.offsetHeight + optionAllowance(doc, picks.optionIds, row) <= room + 1;
      });
      // With every pick already made the allowance is zero, so check what is really there.
      if (!fits && inner.offsetHeight > room + 1) noFit.current?.();
    };
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => { live = false; window.removeEventListener('resize', measure); };
  }, [doc, picks.choiceId, optionKey]);

  // Pages sit side by side. Only the current one, and the one being pulled into
  // view, are drawn.
  const slide = index => {
    const o = index - cur;
    const seen = o === 0 || (o === 1 && acc > 0) || (o === -1 && acc < 0);
    const at = Math.max(-1, Math.min(1, o)) - (Math.abs(o) <= 1 ? acc : 0);
    return { transform: `translateX(${at * 100}%)`, visibility: seen ? undefined : 'hidden' };
  };
  const fill = i => (i === cur ? Math.max(acc, 0) : i === cur - 1 && acc < 0 ? 1 + acc : i < cur ? 1 : 0);

  const body = id => {
    if (id === 'about') return <Welcome doc={doc} />;
    if (id === 'overview') return <Overview doc={doc} bookingSlot={bookingSlot} afterProject={afterProject} open={setSheet} />;
    if (id === 'price') return <Price doc={doc} picks={picks} readOnly={readOnly} onOpen={onOpen} totals={totals} open={setSheet} />;
    if (id === 'included') return <Work doc={doc} picks={picks} open={setSheet} />;
    if (id === 'timeline') return <Time doc={doc} totals={totals} open={setSheet} />;
    return <Next doc={doc} picks={picks} totals={totals} readOnly={readOnly} cta={cta} nextSteps={nextSteps} ask={ask} extra={extra} go={go} priceAt={priceAt} name={sections[sections.length - 1].name} />;
  };

  const prev = sections[cur - 1];
  const next = sections[cur + 1];
  const target = acc > 0 ? next : acc < 0 ? prev : null;
  const showTotal = doc.priced && cur > priceAt && section.id !== 'next';
  const hint = <span className="ep-hint">Scroll, swipe, or press <kbd>&rarr;</kbd> {next ? 'for the next section' : 'or use the bar above'}</span>;
  // On a phone, Back moves into More so the section names have room.
  const tools = (
    <>
      {narrow && back}
      {actions}
      <button type="button" className="cx-btn cx-btn-small" onClick={() => { close(); onExit?.(); }}>One page</button>
    </>
  );

  return (
    <div className={`cx cx-letter ep${dragging ? ' is-dragging' : ''}`} ref={root}>
      <a className="ep-skip" href="#price" onClick={e => { e.preventDefault(); go(priceAt, true); }}>Skip to the price</a>
      <header className="ep-top">
        {back && !narrow && <div className="ep-back">{back}</div>}
        <img className="cx-wordmark ep-mark" src={WORDMARK.src} width={WORDMARK.width} height={WORDMARK.height} alt={WORDMARK.alt} />
        <nav className="ep-progress" aria-label="Estimate sections">
          <ol>
            {sections.map((s, i) => (
              <li key={s.id}>
                <button type="button" className={`ep-seg${i === cur ? ' is-cur' : ''}`} aria-current={i === cur ? 'step' : undefined}
                  aria-label={`Section ${i + 1} of ${sections.length}: ${s.name}`} onClick={() => go(i, true)}>
                  <span className="ep-seg-name"><b aria-hidden="true">{String(i + 1).padStart(2, '0')}</b><span className="ep-wide">{s.name}</span><span className="ep-short">{s.short}</span></span>
                  <span className="ep-track"><i style={{ transform: `scaleX(${fill(i)})` }} /></span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        {narrow ? <button type="button" className="ep-dots" aria-haspopup="dialog" aria-label="More options" onClick={() => setSheet('more')}><span aria-hidden="true">&#8943;</span></button>
          : <div className="cx-actions ep-actions">{tools}</div>}
      </header>

      <main className="ep-stage" ref={stage}>
        {sections.map((s, i) => (
          <div key={s.id} className="ep-screen" data-screen={s.id} style={slide(i)} aria-hidden={i === cur ? undefined : true}>{body(s.id)}</div>
        ))}
      </main>
      {target && Math.abs(acc) > 0.04 && Math.abs(acc) < 1 && <div className="ep-peek" aria-hidden="true">{acc > 0 ? 'Keep going' : 'Back to'} · {target.name}</div>}

      <footer className="ep-bar">
        {prev ? <button type="button" className="ep-btn" onClick={() => step(-1)} aria-label={`Back to ${prev.name}`}><span aria-hidden="true">&larr; </span>Back</button> : <span />}
        <div className="ep-bar-mid" aria-live="polite">
          {!showTotal ? hint : totals.needsChoice ? <span>Pick a Choice</span> : <><span className="ep-bar-label">{totals.choice ? totals.choice.tag : 'Your total'}</span><strong>{money(totals.total)}</strong></>}
        </div>
        {next ? <button type="button" className="ep-btn ep-btn-next" onClick={() => step(1)} aria-label={`Next: ${next.name}`}><span className="ep-wide">Next: {next.name}</span><span className="ep-short">{next.short}</span><span aria-hidden="true"> &rarr;</span></button> : <span />}
      </footer>
      <p className="cx-sr" role="status">Section {cur + 1} of {sections.length}: {section.name}</p>
      {picks.error && section.id !== 'next' && <div className="ep-error" role="alert">{picks.error}</div>}

      {sheet === 'letter' && (
        <Sheet title="Our letter" onClose={close}>
          <div className="cp-letter"><p>{doc.client.firstName},</p>{paragraphs(doc.summary).map((p, i) => <p key={i}>{p}</p>)}{doc.recommendation && <p>{doc.recommendation}</p>}</div>
        </Sheet>
      )}
      {sheet === 'video' && (
        <Sheet title="Welcome video" onClose={close}>
          {videoEmbed(doc.videoUrl)
            ? <div className="cx-video"><iframe src={videoEmbed(doc.videoUrl)} title="Welcome video" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
            : <p><a className="cx-link" href={doc.videoUrl} target="_blank" rel="noopener noreferrer">Open the welcome video</a></p>}
        </Sheet>
      )}
      {sheet === 'work' && <Sheet title="What’s included" onClose={close}><AllWork doc={doc} onOpen={onOpen} /></Sheet>}
      {sheet === 'breakdown' && (
        <Sheet title="Breakdown" onClose={close}>
          <Investment doc={doc} totals={totals} id="ep-breakdown" />
        </Sheet>
      )}
      {sheet === 'timeline' && (
        <Sheet title="Timeline" onClose={close}>
          <ol className="cp-weeks">{doc.timeline.map((t, i) => <li key={i}><span className="cp-wk">{t.label}</span><span>{t.detail}</span></li>)}</ol>
        </Sheet>
      )}
      {sheet === 'fine' && hasTimeSection(doc) && <Sheet title="The fine print" onClose={close}><FinePrint doc={doc} /></Sheet>}
      {sheet === 'more' && (
        <Sheet title="More" onClose={close}>
          {/* A tool that opens its own popup needs this sheet out of the way. */}
          <div className="ep-tools" onClick={e => { const b = e.target.closest('button, a'); if (b && !b.disabled && !b.getAttribute('aria-haspopup')) setTimeout(close, 0); }}>{tools}</div>
        </Sheet>
      )}
    </div>
  );
}
