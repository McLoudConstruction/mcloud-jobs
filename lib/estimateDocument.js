// Turns stored rows into the one description of an estimate that the customer
// portal, the share link and the PDF all read.
//
// Everything here is picked by name. Costs, margins, tax settings, internal
// notes and photo records never enter the result, so they cannot leak through
// a screen or a link.
import {
  sortedChoices, splitGroups, choiceParts, basePrice, baseScope, estimateType, initialSelection,
  computeTotals, gcByChoice, durationDays, validUntil, estimateDate, longDate, daysLeft, projectTitle, firstName,
  isSigned, TYPE_LABELS,
} from './estimateModel.js';
import { isScopes, scopeLayout, orderedRows, pickLabel, hasScopePick } from './estimateScopes.js';
import { offerText, unfinishedBundles } from './estimateBundles.js';
import { effectiveTerms, depositAmount, paymentSchedule, describeTerms, customerTerms, splitAssumptions } from './paymentTerms.js';
import { companyProfile } from './companyProfile.js';
import { STANDARD_ASSUMPTIONS_RESIDENTIAL, STANDARD_ASSUMPTIONS_COMMERCIAL } from './constants.js';

const text = v => String(v ?? '').trim();
const price = v => (v === null || v === undefined || v === '' ? null : Number(v));

function publicLine(raw, mediaByLine) {
  const line = typeof raw === 'string' ? { text: raw } : raw || {};
  if (!text(line.text)) return null;
  const media = (line.id && mediaByLine[line.id]) || [];
  const amount = price(line.amount);
  return {
    id: line.id || null,
    text: text(line.text),
    detail: text(line.detail),
    note: text(line.note),
    amount: Number.isFinite(amount) ? amount : null,
    changeType: line.change_type || '',
    compareKey: text(line.compare_key),
    swatchLabel: text(line.swatch_label),
    photos: media.filter(m => m.kind !== 'swatch' && m.url).map(m => ({ url: m.url, caption: text(m.caption), kind: m.kind })),
    swatches: media.filter(m => m.kind === 'swatch' && m.url).map(m => ({ url: m.url, caption: text(m.caption) || text(line.swatch_label) })),
  };
}

const publicLines = (items, mediaByLine) => (items || []).map(i => publicLine(i, mediaByLine)).filter(Boolean);

function clientBlock(job) {
  const name = text(job.customer_name);
  const contact = text(job.customer_contact);
  const street = [job.billing_street, job.billing_unit].map(text).filter(Boolean).join(' ');
  const cityLine = [text(job.billing_city), [job.billing_state, job.billing_zip].map(text).filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const lines = street ? [street, cityLine].filter(Boolean) : text(job.billing_address) ? [text(job.billing_address)] : [];
  return {
    name,
    contact: contact && contact.toLowerCase() !== name.toLowerCase() ? contact : '',
    addressLines: lines,
    firstName: firstName(job),
  };
}

// input: { job, choices, groups, media, settings, contractPrice, proposal,
//          preparer, materials, approval }
export function buildEstimateDocument(input) {
  const { job, settings = {}, proposal = null, media = [], preparer = null, materials = [], approval = null, now = new Date() } = input;
  const submitted = !proposal && !!job.estimate_groups_submitted_at;
  const signed = isSigned(job);
  const open = !proposal && !submitted && !signed;
  const choices = open ? sortedChoices(job, input.choices) : [];
  const groups = open ? input.groups || [] : [];
  const contractPrice = proposal ? proposal.contract_price : input.contractPrice;

  const mediaByLine = {};
  for (const m of media) (mediaByLine[m.line_id] = mediaByLine[m.line_id] || []).push(m);

  const { options: unordered, generalConditions } = splitGroups(groups);
  const layout = open && isScopes(job) ? scopeLayout(input.scopes, unordered) : null;
  const options = layout ? orderedRows(layout) : unordered;
  const selection = initialSelection({ job, choices, groups });
  const baseItems = proposal ? proposal.scope_items : choices.length ? [] : open ? baseScope(job) : job.scope_items;
  const base = proposal || !open ? Number(contractPrice) || 0 : basePrice(job, contractPrice);

  const { terms } = effectiveTerms(job, settings);
  const until = validUntil(job, settings, proposal, now);
  const dated = estimateDate(job, proposal, now);
  const validDays = Math.max(0, Math.round((Date.parse(until) - Date.parse(dated)) / 86400000));

  const doc = {
    jobId: job.id,
    proposalId: proposal?.id || null,
    number: text(job.project_number) || text(job.estimate_number) || '',
    proposalName: proposal ? text(proposal.name) : '',
    date: dated,
    dateLabel: longDate(dated),
    validUntil: until,
    validUntilLabel: longDate(until),
    daysLeft: daysLeft(until, now),
    projectType: job.project_type === 'commercial' ? 'commercial' : 'residential',
    title: projectTitle(job),
    summary: text(job.description),
    client: clientBlock(job),
    projectAddress: text(job.project_address),
    open,
    submitted,
    submittedAt: job.estimate_groups_submitted_at || null,
    signed,
    clientContract: job.contract_source === 'client',
    sent: !!(proposal ? proposal.sent_at : job.proposal_sent_at),
    baseLines: publicLines(baseItems, mediaByLine),
    basePrice: choices.length ? 0 : base,
    priced: !open || choices.length > 0 || base > 0 || options.length > 0,
    choices: choices.map((c, i) => {
      const parts = choiceParts(c.label, i);
      // Only set when this estimate prices general conditions by Choice.
      const own = generalConditions && gcByChoice(choices) ? {
        generalConditions: { price: price(c.gc_price), description: text(c.gc_description), lines: publicLines(c.gc_scope_items, mediaByLine) },
      } : {};
      return {
        ...own,
        id: c.id, tag: parts.tag, name: parts.name, description: text(c.description), price: price(c.price),
        durationDays: Number(c.duration_days) || null, recommended: c.id === job.recommended_scope_option_id,
        lines: publicLines(c.scope_items, mediaByLine),
      };
    }),
    options: options.map(g => ({
      id: g.id, label: text(layout ? pickLabel(layout, g) : g.label), description: text(g.description), price: price(g.price),
      durationDays: Number(g.duration_days) || null, lines: publicLines(g.scope_items, mediaByLine),
      ...(layout ? { scopeId: g.scope_id || null, role: g.role || 'addon', name: text(g.label) } : {}),
    })),
    ...(layout ? {
      scopes: layout.list.filter(l => l.choices.length).map(l => ({
        id: l.scope.id, name: text(l.scope.label), description: text(l.scope.description),
        choiceIds: l.choices.map(c => c.id), addonIds: l.addons.map(a => a.id),
      })),
      bundles: (input.bundles || []).filter(b => !unfinishedBundles([b]).length
        && b.scope_ids.every(id => layout.list.some(l => l.scope.id === id && l.choices.length)))
        .map(b => ({ id: b.id, label: text(b.label), kind: b.kind, value: Number(b.value), scope_ids: b.scope_ids, choice_ids: b.choice_ids || [], sort_order: b.sort_order, created_at: b.created_at })),
    } : {}),
    // Taken off when the customer submitted. The saved price is already less.
    ...(!open && !proposal && job.estimate_savings?.length
      ? { savings: job.estimate_savings.map(s => ({ id: s.id, label: text(s.label), amount: Number(s.amount) || 0 })) } : {}),
    generalConditions: generalConditions ? {
      id: generalConditions.id, label: text(generalConditions.label) || 'General conditions',
      description: text(generalConditions.description), price: price(generalConditions.price),
      lines: publicLines(generalConditions.scope_items, mediaByLine),
      ...(generalConditions.gc_config ? { rule: generalConditions.gc_config } : {}),
    } : null,
    selection,
    paymentTerms: terms,
    timeline: (job.estimate_timeline || []).filter(t => text(t.label) || text(t.detail))
      .map(t => ({ label: text(t.label), detail: text(t.detail), durationDays: Number(t.duration_days) || null })),
    recommendation: text(job.recommendation_note),
    preparer: preparer ? { name: text(preparer.full_name), bio: text(preparer.bio), photoUrl: preparer.photoUrl || null } : null,
    videoUrl: /^https:\/\//i.test(text(settings.welcome_video_url)) ? text(settings.welcome_video_url) : '',
    company: companyProfile(settings),
    materials: materials.map(m => ({ description: text(m.description), url: m.url })),
    // Signed documents keep their terms exactly as stored.
    storedTerms: proposal ? proposal.additional_terms : job.additional_terms,
    approval: approval || null,
  };
  doc.type = choices.length ? 'choices' : open ? estimateType({ job, choices, groups, contractPrice }) : 'single';
  doc.typeLabel = TYPE_LABELS[doc.type];
  const first = summarize(doc, doc.selection);
  const stored = (doc.storedTerms || []).filter(t => text(t?.text));
  // A saved proposal with no terms of its own shows none, as before.
  const lines = proposal && !stored.length ? [] : customerTerms({
    stored,
    standard: doc.projectType === 'commercial' ? STANDARD_ASSUMPTIONS_COMMERCIAL : STANDARD_ASSUMPTIONS_RESIDENTIAL,
    terms,
    validDays,
    total: choices.length || options.length ? 0 : first.total,
    signed,
  });
  Object.assign(doc, splitAssumptions(lines));
  delete doc.storedTerms;
  return doc;
}

// The general conditions the customer reads for one Choice.
export function generalFor(doc, choice) {
  if (!doc.generalConditions) return null;
  if (!choice?.generalConditions) return doc.generalConditions;
  return { ...doc.generalConditions, ...choice.generalConditions, perChoice: true, choiceTag: choice.tag };
}

// Still waiting on the pick that has to be made before anything can go ahead.
export function waitingForPick(doc, choiceId, optionIds) {
  if (doc.scopes) return !hasScopePick(doc.options, optionIds);
  return doc.choices.length > 0 && !choiceId;
}

// Savings the customer could still get.
export function offersFor(doc, totals) {
  const got = new Set(totals.bundles.map(b => b.id));
  return (doc.bundles || []).filter(b => !got.has(b.id)).map(b => ({ id: b.id, text: offerText(b, doc.scopes, doc.options) }));
}

// The numbers for one set of picks. Used live in the portal and by the PDF.
export function summarize(doc, selection) {
  const job = { estimate_mode: doc.scopes ? 'scopes' : doc.choices.length ? 'multi' : 'single', estimate_timeline: doc.timeline.map(t => ({ duration_days: t.durationDays })) };
  const choices = doc.choices.map((c, i) => ({ id: c.id, price: c.price, duration_days: c.durationDays, sort_order: i, gc_price: c.generalConditions?.price ?? null }));
  const groups = [
    ...doc.options.map((o, i) => ({ id: o.id, price: o.price, duration_days: o.durationDays, sort_order: i, role: o.role, scope_id: o.scopeId })),
    ...(doc.generalConditions ? [{ id: doc.generalConditions.id, price: doc.generalConditions.price, is_general_conditions: true, gc_config: doc.generalConditions.rule }] : []),
  ];
  const totals = computeTotals({ job, choices, groups, bundles: doc.bundles, contractPrice: doc.basePrice, choiceId: selection?.choiceId, optionIds: selection?.optionIds });
  if (doc.savings) {
    const saved = Math.round(doc.savings.reduce((s, b) => s + b.amount, 0) * 100) / 100;
    Object.assign(totals, { bundles: doc.savings, savings: saved, base: Math.round((totals.total + saved) * 100) / 100 });
  }
  const choice = totals.choice ? doc.choices.find(c => c.id === totals.choice.id) : null;
  const selected = doc.options.filter(o => totals.selected.some(s => s.id === o.id));
  return {
    ...totals,
    choice,
    selected,
    general: generalFor(doc, choice),
    deposit: depositAmount(doc.paymentTerms, totals.total),
    schedule: paymentSchedule(doc.paymentTerms, totals.total),
    termsText: describeTerms(doc.paymentTerms, totals.total),
    durationDays: durationDays({ job, choice: totals.choice, selected: totals.selected }),
  };
}

// "Compare" shows only what differs between Choices. Lines are matched by their
// compare group, or by identical wording.
export function compareChoices(doc) {
  const rows = new Map();
  doc.choices.forEach((c, index) => {
    for (const line of c.lines) {
      const key = (line.compareKey || line.text).toLowerCase();
      if (!rows.has(key)) rows.set(key, { key, group: line.compareKey, cells: doc.choices.map(() => []) });
      rows.get(key).cells[index].push(line.text);
    }
  });
  return [...rows.values()].map(row => {
    const cells = row.cells.map(list => list.join('; '));
    const present = cells.filter(Boolean);
    const wordings = new Set(present.map(v => v.toLowerCase())).size;
    const same = present.length === cells.length && wordings === 1;
    // Lines worded differently are named for their compare group.
    const label = wordings > 1 && row.group ? row.group.charAt(0).toUpperCase() + row.group.slice(1) : present[0] || '';
    return { key: row.key, label, cells, same };
  });
}
