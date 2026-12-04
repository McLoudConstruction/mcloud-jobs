'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ScopeLines from '../ScopeLines';
import Breadcrumb from '../Breadcrumb';
import CostLines, { money } from './CostLines';
import EstimateSetupCard from '../EstimateSetupCard';
import EstimateSendStatus from '../EstimateSendStatus';
import CompareCard from './CompareCard';
import GcChecklist from './GcChecklist';
import GcPercent, { gcDefaults } from './GcPercent';
import WriteWithAI from './WriteWithAI';
import VoiceNotes from '../VoiceNotes';
import EstimateType from './EstimateType';
import ScopeParts from './ScopeParts';
import BundleCard from './BundleCard';
import { isScopes, scopeLayout, previewPicks, startPatches } from '../../lib/estimateScopes';
import { percentLines } from '../../lib/gcPercent';
import { applySuggestions } from '../../lib/aiScope';
import { unlockEstimate } from '../../lib/estimateUnlock';
import { appendLines } from '../../lib/scopeItems';
import { wordingFromBook } from '../../lib/kitCosts';
import OutsideTracking from '../OutsideTracking';
import { compareChoices } from '../../lib/choiceCompare';
import { authedFetch } from '../../lib/aiFetch';
import { supabase } from '../../lib/supabaseClient';
import { jobHref } from '../../lib/links';
import { askConfirm, askText, notify } from '../../lib/dialogs';
import { createSaver } from '../../lib/autosave';
import { targetPrice, priceFollows, priceToSave } from '../../lib/estimatePrice';
import { builderTargets, itemsFor, scopeFields, editRules, meterSteps, nextChoiceLabel, SOURCE_TABLE } from '../../lib/estimateBuilder';
import * as db from '../../lib/estimateBuilderData';
import { checkReadiness } from '../../lib/readiness';
import { estimateSummary, gcByChoice, isSigned, splitGroups } from '../../lib/estimateModel';
import { describeTerms, effectiveTerms } from '../../lib/paymentTerms';
import { marginStatus, COMPANY_MARGIN_PERCENT } from '../../lib/redesign/pricing';
import { useContractMinimumSetting } from '../../lib/contractMinimum';
import { useStaffAuth } from '../../lib/staffAuthContext';
import { useLayout } from '../../lib/useLayout';

const clean = v => Number(String(v ?? '').replace(/[$,\s]/g, '')) || 0;

function companyDefaults(settings) {
  return {
    companyMarginPercent: settings.default_margin_percent ?? COMPANY_MARGIN_PERCENT,
    companyTaxPercent: settings.default_material_tax_percent ?? 0,
  };
}

function calculate(data, target) {
  const items = itemsFor(target, data.items).map(i => ({ ...i, quantity: clean(i.quantity), unit_price: clean(i.unit_price) }));
  return targetPrice(items, {
    marginPercent: target.row.estimate_margin_percent,
    taxPercent: target.row.estimate_sales_tax_percent,
    ...companyDefaults(data.settings),
  });
}

const rowPatch = (data, target, patch) => {
  if (target.kind === 'base') return { ...data, job: { ...data.job, ...patch } };
  const list = target.kind === 'choice' ? 'choices' : 'groups';
  return { ...data, [list]: data[list].map(r => (r.id === target.id ? { ...r, ...patch } : r)) };
};

const WORDING = {
  price: t => t.replace(' on the Cost tab', '').replace('Save a price on the Cost or Pricing tab.', 'Add costs so there is a price.'),
};

export default function EstimateBuilder({ jobId }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveState, setSaveState] = useState({ status: 'saved', message: '' });
  const [activeKey, setActiveKey] = useState(null);
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState(0);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupRev, setSetupRev] = useState(0);
  const [taxNote, setTaxNote] = useState('');
  const [aiNote, setAiNote] = useState('');
  const dataRef = useRef(null);
  const follows = useRef({});
  const saverRef = useRef(null);
  if (!saverRef.current) saverRef.current = createSaver({ persist: db.persist, onState: setSaveState });
  const saver = saverRef.current;
  const { photoPath } = useStaffAuth();
  const router = useRouter();
  const { on: light } = useLayout();
  const minimum = useContractMinimumSetting(data?.job?.project_type);

  const commit = useCallback(next => { dataRef.current = next; setData(next); return next; }, []);

  const reload = useCallback(async () => {
    try {
      const next = await db.loadBuilder(jobId);
      commit(next);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }, [jobId, commit]);

  useEffect(() => {
    reload();
    supabase.from('estimate_line_media').select('id', { count: 'exact', head: true }).eq('job_id', jobId).not('photo_id', 'is', null)
      .then(({ count }) => setPhotos(count || 0));
  }, [reload, jobId]);

  // Nothing typed is lost on the way out.
  useEffect(() => {
    const warn = e => { if (saver.state().status !== 'saved') { e.preventDefault(); e.returnValue = ''; } };
    const hide = () => { if (document.visibilityState === 'hidden') saver.flush(); };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', hide);
      saver.flush();
    };
  }, [saver]);

  const targetsOf = d => builderTargets({ job: d.job, choices: d.choices, groups: d.groups, contractPrice: d.contractPrice, scopes: d.scopes });

  // Writes a target's price and cost. A price set by hand is left alone.
  function savePrice(next, target, calc, { force = false } = {}) {
    const rules = editRules(next.job);
    // The checklist sets the general conditions price itself.
    if (rules.locked || (target.kind === 'general' && (next.gc?.length || target.row.gc_config))) return next;
    const table = SOURCE_TABLE[target.kind];
    const writeCost = { projected_cost: Math.round(calc.cost * 100) / 100 };
    // A part with a blank cost is not priced from what is there so far.
    const waiting = itemsFor(target, next.items).some(i => i.needs_price);
    const allowed = !waiting && (force || (follows.current[target.key] && !rules.manualPrice));
    // No costs means nothing to price: the saved price is not wiped.
    const price = allowed && calc.sale > 0
      ? priceToSave({ saved: target.price, calculated: calc.sale, minimum: target.kind === 'base' ? minimum : 0 })
      : null;
    let out = rowPatch(next, target, price === null || target.kind === 'base' ? writeCost : { ...writeCost, price });
    if (target.kind === 'base') {
      saver.queue(`jobs|${target.id}`, writeCost);
      if (price !== null) {
        out = { ...out, contractPrice: price };
        saver.queue(`job_financials|${target.id}`, { contract_price: price });
      }
    } else {
      saver.queue(`${table}|${target.id}`, price === null ? writeCost : { ...writeCost, price });
    }
    return out;
  }

  // Applies a change that affects money, then updates that target's price.
  function changeCosts(key, apply) {
    const before = dataRef.current;
    const old = targetsOf(before).find(t => t.key === key);
    if (old && follows.current[key] === undefined) {
      follows.current[key] = priceFollows({ saved: old.price, calculated: calculate(before, old).sale, minimum: old.kind === 'base' ? minimum : 0 });
    }
    let next = apply(before);
    const target = targetsOf(next).find(t => t.key === key);
    if (target) next = savePrice(next, target, calculate(next, target));
    commit(next);
  }

  function editRow(target, patch, { money: affectsMoney = false } = {}) {
    const apply = d => rowPatch(d, target, patch);
    saver.queue(`${SOURCE_TABLE[target.kind]}|${target.id}`, normalize(patch));
    if (affectsMoney) changeCosts(target.key, apply); else commit(apply(dataRef.current));
  }

  // Percent boxes keep what is typed on screen and save a number or nothing.
  function normalize(patch) {
    const out = { ...patch };
    for (const f of ['estimate_margin_percent', 'estimate_sales_tax_percent']) {
      if (!(f in out)) continue;
      const n = String(out[f]).trim() === '' ? null : Number(out[f]);
      out[f] = n !== null && Number.isFinite(n) && n >= 0 && n < 100 ? n : null;
    }
    return out;
  }

  // Adding, removing and copying records: save first, do it, read again.
  async function structural(fn) {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await saver.flush())) throw new Error('Some changes are not saved yet. Press Retry first.');
      await fn();
      await saver.flush();
      await reload();
    } catch (err) {
      await notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  const wrap = children => <div className={light ? 'container lt eb eb-lt' : 'container container-wide eb'}>{children}</div>;
  if (loadError) return wrap(<div className="error-text">{loadError}</div>);
  if (!data) return wrap(<div className="empty-state">Loading…</div>);
  const { job, settings } = data;
  const back = <Breadcrumb href={jobHref(jobId, 'cost')} label={job.customer_name || 'Job'} />;
  const rules = editRules(job);
  const targets = targetsOf(data);
  const scopesOn = isScopes(job);
  const layout = scopesOn ? scopeLayout(data.scopes, splitGroups(data.groups).options) : null;
  // With several scopes the total previews every one of them.
  const shown = layout ? previewPicks(layout) : null;
  // An estimate switched to scopes always has one, but never show a blank screen.
  const target = targets.find(t => t.key === activeKey) || targets[0]
    || { key: 'base', kind: 'base', id: job.id, label: 'Estimate', row: job, price: 0, scope: [] };
  const entry = layout && target.row.scope_id ? layout.list.find(l => l.scope.id === target.row.scope_id) : null;
  const onlyWay = !!entry && target.row.role === 'choice' && entry.choices.length < 2;
  const calc = calculate(data, target);
  const items = itemsFor(target, data.items);
  const choices = targets.filter(t => t.kind === 'choice');
  const options = targets.filter(t => t.kind === 'option');
  const isPicked = t => (shown ? shown.includes(t.id) : !!t.row.included);
  const general = targets.find(t => t.kind === 'general');
  const defaults = companyDefaults(settings);
  const floor = target.kind === 'base' ? minimum : 0;
  const saved = Number(target.price) || 0;
  const expected = priceToSave({ saved, calculated: calc.sale, minimum: floor });
  const differs = calc.sale > 0 && Math.abs(saved - expected) >= 0.01;

  const compare = compareChoices(choices);
  const changesFor = id => compare?.others.find(o => o.id === id && !o.empty)?.changes;
  const recommended = choices.find(c => c.id === job.recommended_scope_option_id) || choices[0] || null;
  const summary = estimateSummary({
    job, choices: data.choices, groups: data.groups, contractPrice: data.contractPrice, settings,
    bundles: data.bundles, choiceId: recommended?.id || null, optionIds: options.filter(isPicked).map(o => o.id),
  });
  const byChoice = gcByChoice(data.choices);
  const gcRow = byChoice ? data.gc?.find(r => r.choice_id === recommended?.id) : null;
  const bought = targets.filter(t => (t.kind === 'choice' ? t.id === recommended?.id : t.kind === 'option' ? isPicked(t) : t.kind === 'general' ? summary.generalConditionsApplies : !scopesOn));
  // Percentage general conditions: the same share of the picked costs, plus the flat items.
  const rule = general?.row.gc_config || null;
  const workCost = bought.filter(t => t.kind !== 'general').reduce((s, t) => s + calculate(data, t).cost, 0);
  const ruleCost = rule && summary.generalConditionsApplies
    ? Math.round(workCost * Number(rule.percent)) / 100 + (Number(data.gc?.find(r => r.method === 'percent')?.cost) || 0) : 0;
  const costOf = t => (t.kind === 'general' && rule ? ruleCost : t.kind === 'general' && byChoice ? Number(gcRow?.cost) || 0 : calculate(data, t).cost);
  const cost = bought.reduce((s, t) => s + costOf(t), 0);
  // The new method applies once migration 220 has been run. A work day checklist
  // already on an estimate stays until it is switched.
  const oldChecklist = !rule && (data.gc || []).length > 0;
  const percentCard = !!data.gcItems && !oldChecklist;
  const profit = summary.total - cost;
  const margin = summary.total > 0 ? (profit / summary.total) * 100 : null;
  const status = marginStatus(margin, Number(defaults.companyMarginPercent));
  const readiness = checkReadiness({
    job, bundles: data.bundles, choices: data.choices, groups: data.groups, contractPrice: data.contractPrice, settings, taggedPhotos: photos, preparer: { photo_storage_path: photoPath },
    unpricedCosts: data.items.filter(i => i.needs_price && !i.merged_from_group_id).length,
    gcOpen: (data.gc || []).filter(r => r.price === null).length,
  });
  const terms = effectiveTerms(job, settings).terms;

  // The preview must show what was just typed.
  const totalNote = scopesOn ? ', every scope' : choices.length || options.length ? ', as recommended' : '';
  const type = scopesOn ? 'scopes' : choices.length ? 'choices' : 'single';
  const canScopes = data.scopes !== null && !job.proposal_sent_at;
  const preview = async () => {
    if (await saver.flush()) router.push(`/jobs/${jobId}/proposal`);
    else await notify('Some changes are not saved yet. Press Retry first.');
  };
  const first = String(job.customer_name || '').split(' ')[0];
  const marginLine = margin === null ? status.label : `${margin.toFixed(1)}%`;

  const chip = (t, name) => (
    <button key={t.key} type="button" role="tab" aria-selected={t.key === target.key} className={`eb-chip ${t.key === target.key ? 'active' : ''}`} onClick={() => setActiveKey(t.key)}>
      <span>{name || t.label}</span>
      <small>{t.kind === 'general' && byChoice ? 'By Choice' : t.kind === 'general' && t.row.gc_config ? money(summary.generalConditions) : Number(t.price) ? money(t.price) : 'No price'}{t.kind === 'choice' && t.id === job.recommended_scope_option_id ? ' · Recommended' : ''}{t.kind === 'option' && t.row.included ? (scopesOn ? ' · Starts selected' : ' · Selected') : ''}{t.kind === 'choice' && changesFor(t.id) ? ` · ${changesFor(t.id)} change${changesFor(t.id) === 1 ? '' : 's'}` : ''}</small>
    </button>
  );

  function changeItem(id, patch) {
    saver.queue(`job_estimate_items|${id}`, patch);
    // The database clears the flag when a cost is typed; match it here.
    const priced = clean(patch.unit_price) > 0;
    changeCosts(target.key, d => ({ ...d, items: d.items.map(i => (i.id === id ? { ...i, ...patch, ...(priced && i.needs_price ? { needs_price: false } : {}) } : i)) }));
  }
  async function addLines(lines) {
    try {
      const rows = await db.addCostLines(jobId, scopeFields(target), lines);
      changeCosts(target.key, d => ({ ...d, items: [...d.items, ...rows] }));
      // A price book item brings its customer wording with it.
      const now = targetsOf(dataRef.current).find(t => t.key === target.key);
      const scope = now && wordingFromBook(now.row.scope_items, lines, dataRef.current.book);
      if (scope) editRow(now, { scope_items: scope });
      return true;
    } catch (err) {
      await notify(`Not added: ${err.message}`);
      return false;
    }
  }
  async function deleteLine(item) {
    if (!(await askConfirm(`Delete "${item.description || 'this line'}"?`))) return;
    try {
      saver.drop(`job_estimate_items|${item.id}`);
      await db.deleteCostLine(item.id);
      changeCosts(target.key, d => ({ ...d, items: d.items.filter(i => i.id !== item.id) }));
    } catch (err) {
      await notify(`Not deleted: ${err.message}`);
    }
  }

  // Job kits, copying, title, timeline, payment terms and validity.
  async function saveSetup(patch) {
    try {
      await db.persist(`jobs|${jobId}`, patch);
      commit({ ...dataRef.current, job: { ...dataRef.current.job, ...patch } });
      return true;
    } catch {
      return false;
    }
  }
  const toggleSetup = async () => {
    if (!setupOpen && !(await saver.flush())) { await notify('Some changes are not saved yet. Press Retry first.'); return; }
    if (setupOpen) await reload();
    setSetupOpen(!setupOpen);
  };

  async function lookupTax() {
    const zip = String(job.project_zip || '').trim().slice(0, 5);
    if (!/^\d{5}$/.test(zip)) { setTaxNote('Add a ZIP code to the project address first.'); return; }
    setTaxNote('Looking up…');
    const key = target.key;
    try {
      const res = await authedFetch(`/api/sales-tax?zip=${zip}`);
      const body = await res.json();
      if (body.error === 'not_configured') { setTaxNote('Automatic lookup is not set up. Enter the rate by hand.'); return; }
      if (!res.ok || body.error) { setTaxNote(body.error || 'Lookup failed.'); return; }
      const now = targetsOf(dataRef.current).find(t => t.key === key);
      if (now) editRow(now, { estimate_sales_tax_percent: String(body.percent) }, { money: true });
      setTaxNote(`${body.percent}% for ZIP ${zip}. Confirm before sending.`);
    } catch {
      setTaxNote('Lookup failed.');
    }
  }

  const addChoice = () => structural(async () => {
    if (!choices.length) {
      if (!(await askConfirm('Add Choices? The current scope and costs become Choice A, and an empty Choice B is added.'))) return;
      await db.startChoices(jobId, { job, items: data.items, price: data.contractPrice });
    } else {
      await db.createChoice(jobId, { label: nextChoiceLabel(data.choices), sort_order: data.choices.length });
    }
  });
  const copyThis = () => structural(async () => {
    const choice = await db.copyChoice(jobId, target.row, items, nextChoiceLabel(data.choices), data.choices.length);
    setActiveKey(`choice:${choice.id}`);
  });
  const addOption = () => structural(async () => {
    const label = (await askText('Name this Option'))?.trim();
    if (!label) return;
    const row = await db.createGroup(jobId, { label, sort_order: data.groups.length });
    setActiveKey(`option:${row.id}`);
  });
  const addGeneral = () => structural(async () => {
    if (data.gcItems) {
      await db.saveGcPercent(jobId, gcDefaults(data, defaults.companyMarginPercent));
      const made = (await db.loadBuilder(jobId)).groups.find(g => g.is_general_conditions);
      if (made) setActiveKey(`general:${made.id}`);
      return;
    }
    const row = await db.createGroup(jobId, { label: 'General conditions', is_general_conditions: true, sort_order: 999 });
    setActiveKey(`general:${row.id}`);
  });
  // Several scopes.
  const nextSort = rows => rows.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0) + 1;
  const nextRowSort = () => nextSort(splitGroups(data.groups).options);
  const toScopes = () => structural(async () => {
    const note = choices.length ? ' The Choices become ways of doing it.' : '';
    const name = (await askText(`Name the first scope, like Shower or Kitchen.${note}`))?.trim();
    if (!name) return;
    await db.startScopes(jobId, name);
    if (!(await db.loadBuilder(jobId)).scopes?.length) await db.createScope(jobId, name, 0);
    setActiveKey(null);
  });
  const fromScopes = to => structural(async () => {
    if (layout.list.length > 1) throw new Error('Delete all but one scope first.');
    const ways = layout.list[0]?.choices.length || 0;
    if (to === 'single' && ways > 1) throw new Error('Delete all but one Choice in the scope first.');
    await db.stopScopes(jobId);
    if (to === 'choices' && ways < 2) {
      const now = await db.loadBuilder(jobId);
      await db.startChoices(jobId, { job: now.job, items: now.items, price: now.contractPrice });
    }
    setActiveKey(null);
  });
  const switchType = to => {
    if (to === type) return;
    if (to === 'scopes') {
      if (data.scopes === null) { notify('Multiple scopes needs the latest database update.'); return; }
      toScopes();
    } else if (type === 'scopes') fromScopes(to);
    else if (to === 'choices') addChoice();
    else structural(async () => {
      if (data.choices.length > 1) throw new Error('Delete all but one Choice first.');
      if (data.scopes === null) throw new Error('This needs the latest database update.');
      // Through scopes and back turns the one Choice into the single scope.
      await db.startScopes(jobId, 'Scope');
      await db.stopScopes(jobId);
      setActiveKey(null);
    });
  };
  const addScope = () => structural(async () => {
    const name = (await askText('Name this scope'))?.trim();
    if (!name) return;
    const { row } = await db.createScope(jobId, name, nextSort(layout.list.map(l => l.scope)));
    setActiveKey(`option:${row.id}`);
  });
  const addWay = on => structural(async () => {
    const first = on.choices.length === 1 && on.choices[0].label === on.scope.label ? on.choices[0] : null;
    const current = first ? (await askText(`What should the current way of doing ${on.scope.label} be called?`))?.trim() : '';
    if (first && !current) return;
    const name = (await askText(`Name the new Choice for ${on.scope.label}`))?.trim();
    if (!name) return;
    if (first) await db.persist(`estimate_groups|${first.id}`, { label: current });
    const row = await db.createGroup(jobId, { label: name, sort_order: nextRowSort(), scope_id: on.scope.id, role: 'choice' });
    setActiveKey(`option:${row.id}`);
  });
  const addAddon = on => structural(async () => {
    const name = (await askText(on ? `Name this add-on for ${on.scope.label}` : 'Name this add-on for the whole project'))?.trim();
    if (!name) return;
    const row = await db.createGroup(jobId, { label: name, sort_order: nextRowSort(), scope_id: on?.scope.id || null, role: 'addon' });
    setActiveKey(`option:${row.id}`);
  });
  function renameScope(on, label) {
    saver.queue(`estimate_scopes|${on.scope.id}`, { label });
    let next = { ...dataRef.current, scopes: dataRef.current.scopes.map(s => (s.id === on.scope.id ? { ...s, label } : s)) };
    // A scope done one way carries the same name on that way.
    const only = on.choices.length === 1 && on.choices[0].label === on.scope.label ? on.choices[0] : null;
    if (only) {
      saver.queue(`estimate_groups|${only.id}`, { label });
      next = { ...next, groups: next.groups.map(g => (g.id === only.id ? { ...g, label } : g)) };
    }
    commit(next);
  }
  const deleteScope = on => structural(async () => {
    if (!(await askConfirm(`Delete the ${on.scope.label} scope with its Choices, add-ons and costs?`))) return;
    const gone = [...on.choices, ...on.addons].map(r => r.id);
    for (const i of data.items.filter(i => gone.includes(i.group_id))) saver.drop(`job_estimate_items|${i.id}`);
    for (const id of gone) saver.drop(`estimate_groups|${id}`);
    saver.drop(`estimate_scopes|${on.scope.id}`);
    await db.removeRecord('estimate_scopes', on.scope.id);
    setActiveKey(null);
  });
  function changeBundle(bundle, patch) {
    const next = { ...patch };
    if ('value' in next) {
      next.value = String(next.value).replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1');
      if ((next.kind || bundle.kind) === 'percent' && Number(next.value) > 100) next.value = '100';
    }
    saver.queue(`estimate_bundles|${bundle.id}`, 'value' in next ? { ...next, value: Number(next.value) || 0 } : next);
    commit({ ...dataRef.current, bundles: dataRef.current.bundles.map(b => (b.id === bundle.id ? { ...b, ...next } : b)) });
  }
  const addBundle = () => structural(async () => {
    await db.createBundle(jobId, {
      label: 'Bundle savings', sort_order: nextSort(data.bundles),
      scope_ids: layout.list.length === 2 ? layout.list.map(l => l.scope.id) : [],
    });
  });
  const deleteBundle = bundle => structural(async () => {
    if (!(await askConfirm(`Delete ${bundle.label || 'this bundle'}?`))) return;
    saver.drop(`estimate_bundles|${bundle.id}`);
    await db.removeRecord('estimate_bundles', bundle.id);
  });
  const startSelected = on => structural(async () => {
    for (const p of startPatches(splitGroups(data.groups).options, target.id, on)) {
      await db.persist(`estimate_groups|${p.id}`, { included: p.included, default_included: p.included });
    }
  });

  // What was reviewed under Write with AI goes onto the estimate.
  async function applyDraft({ scopes, gc }) {
    let done = false;
    await structural(async () => {
      // Starting Choices leaves an empty second one; the first new scope takes it.
      let spare = null;
      // A new scope on an estimate that does not have scopes yet switches it over.
      let fresh = null;
      if (scopes.some(s => s.to === 'scope') && !scopesOn) {
        const first = scopes.find(s => s.to === 'scope');
        const empty = !choices.length && !Number(data.contractPrice) && !data.items.some(i => !i.group_id && !i.merged_from_group_id)
          && !(job.scope_items || []).some(l => l.text?.trim());
        await db.startScopes(jobId, empty ? first.title : job.job_type || 'Main scope');
        if (empty && !(await db.loadBuilder(jobId)).scopes?.length) fresh = (await db.createScope(jobId, first.title, 0)).row;
      }
      if (scopes.some(s => s.to === 'choice') && !choices.length) {
        await db.startChoices(jobId, { job, items: data.items, price: data.contractPrice });
        spare = (await db.loadBuilder(jobId)).choices[1] || null;
      }
      for (const scope of scopes) {
        // Read again each time: the part may have just been made or added to.
        let now = await db.loadBuilder(jobId);
        let list = targetsOf(now);
        let to = list.find(t => t.key === scope.to);
        // Adding the first Choice turns the base scope into Choice A.
        if (!to && scope.to === 'base') to = list.find(t => t.kind === 'choice' || t.row.role === 'choice');
        if (scope.to === 'scope') {
          let row = fresh;
          fresh = null;
          if (!row) row = (await db.createScope(jobId, scope.title, nextSort(now.scopes || []))).row;
          now = await db.loadBuilder(jobId);
          list = targetsOf(now);
          to = list.find(t => t.id === row.id);
        } else if (scope.to === 'choice' && spare) {
          await db.persist(`estimate_scope_options|${spare.id}`, { label: `Choice B: ${scope.title}` });
          now = await db.loadBuilder(jobId);
          list = targetsOf(now);
          to = list.find(t => t.id === spare.id);
          spare = null;
        } else if (scope.to === 'option' || scope.to === 'choice') {
          const row = scope.to === 'option'
            ? await db.createGroup(jobId, { label: scope.title, sort_order: nextSort(splitGroups(now.groups).options) })
            : await db.createChoice(jobId, { label: `${nextChoiceLabel(now.choices)}: ${scope.title}`, sort_order: now.choices.length });
          now = await db.loadBuilder(jobId);
          list = targetsOf(now);
          to = list.find(t => t.id === row.id);
        }
        if (!to) throw new Error(`"${scope.title}" could not be placed.`);
        await db.persist(`${SOURCE_TABLE[to.kind]}|${to.id}`, { scope_items: appendLines(to.row.scope_items, scope.lines) });
        if (scope.actions?.length) {
          const forOption = to.kind === 'option';
          const { error } = await supabase.from(forOption ? 'estimate_group_actions' : 'job_scope_actions')
            .insert(scope.actions.map(a => ({ ...a, job_id: jobId, ...(forOption ? { group_id: to.id } : {}) })));
          if (error) throw new Error(`The scope was added, but not its trade list: ${error.message}`);
        }
      }
      if (gc.length && data.gcItems) {
        const now = await db.loadBuilder(jobId);
        const group = now.groups.find(g => g.is_general_conditions);
        const saved = now.gc?.find(r => r.method === 'percent');
        const start = gcDefaults(now, defaults.companyMarginPercent);
        await db.saveGcPercent(jobId, {
          percent: group?.gc_config?.percent ?? start.percent, minimum: group?.gc_config?.minimum ?? start.minimum,
          margin: group?.estimate_margin_percent ?? start.margin,
          lines: applySuggestions(percentLines(now.gcItems, saved?.lines), gc),
        });
      }
      done = true;
    });
    return done;
  }
  const unlock = () => structural(async () => {
    if (!(await askConfirm('Unlock this estimate? The scope and price go back to what they were before the customer submitted, and the customer can pick again.'))) return;
    await unlockEstimate(jobId);
  });
  const removeTarget = () => structural(async () => {
    if (!(await askConfirm(`Delete "${target.label}" with its scope and costs?`))) return;
    for (const i of items) saver.drop(`job_estimate_items|${i.id}`);
    if (target.kind === 'general' && (data.gc?.length || target.row.gc_config)) await db.clearGc(jobId);
    await db.removeRecord(SOURCE_TABLE[target.kind], target.id);
    saver.drop(`${SOURCE_TABLE[target.kind]}|${target.id}`);
    setActiveKey(null);
  });

  return wrap(
    <>
      {back}
      <div className="eb-head">
        <div>
          {light ? <h1 className="lt-title">Estimate</h1> : <h2>Estimate</h2>}
          <div className="eb-sub">{job.customer_name}{job.job_type ? ` · ${job.job_type}` : ''}</div>
        </div>
        <div className="eb-save" role="status">
          {saveState.status === 'saving' && 'Saving…'}
          {saveState.status === 'saved' && 'Saved'}
          {saveState.status === 'error' && (<><span className="error-text">Not saved: {saveState.message}</span> <button type="button" className="btn btn-sm" onClick={() => saver.retry()}>Retry</button></>)}
        </div>
      </div>
      {rules.reason && (
        <div className="eb-banner">{rules.reason}
          {job.estimate_groups_submitted_at && !isSigned(job) && !job.estimate_approved_at && <button type="button" className="btn btn-sm" onClick={unlock} disabled={busy}>Unlock to revise</button>}
        </div>
      )}
      <div className="eb-actions" style={{ margin: '0 0 12px' }}>
        <button type="button" className="btn btn-sm" aria-expanded={setupOpen} onClick={toggleSetup}>{setupOpen ? 'Close setup' : 'Job kit, payment terms and validity'}</button>
      </div>
      {setupOpen && (
        <EstimateSetupCard key={setupRev} job={{ ...job, contract_price: data.contractPrice }} jobId={jobId} onSave={saveSetup}
          onApplied={async () => { await reload(); setSetupRev(r => r + 1); }} />
      )}

      <div className="eb-layout">
        <div className="eb-main">
          {data.scopes !== null && (
            <EstimateType type={type} busy={busy} onPick={switchType}
              fixed={rules.locked ? 'View only.' : job.proposal_sent_at ? 'This estimate has been sent, so its type stays as it is.' : ''} />
          )}
          {!rules.locked && (
            <WriteWithAI jobId={jobId} projectType={job.project_type} targets={targets} activeKey={target.key} busy={busy} onApply={applyDraft}
              note={aiNote} setNote={setAiNote} canOption canScope={scopesOn || (canScopes && !choices.length)} scopesMode={scopesOn} canGc={!!data.gcItems && !oldChecklist}
              gcLines={percentLines(data.gcItems || [], data.gc?.find(r => r.method === 'percent')?.lines).map(l => (rule ? l : { ...l, on: false }))} />
          )}
          <VoiceNotes jobId={jobId} onUseText={rules.locked ? null : text => setAiNote(n => (n.trim() ? `${n.trim()}\n${text}` : text))} />
          {layout ? (
            <ScopeParts layout={layout} targets={targets} chip={chip} locked={rules.locked} busy={busy} general={general}
              onRename={renameScope} onAddScope={addScope} onDeleteScope={deleteScope} onAddWay={addWay} onAddAddon={addAddon} onAddGeneral={addGeneral} />
          ) : <div className="card">
            {choices.length > 0 && <div className="eb-group">Choices · pick one</div>}
            <div className="eb-chips" role="tablist" aria-label="Parts of the estimate">
              {choices.length ? choices.map(chip) : chip(targets[0])}
              {!rules.locked && <button type="button" className="eb-chip eb-chip-add" onClick={addChoice} disabled={busy}>+ Choice</button>}
            </div>
            <div className="eb-group">Options · pick any</div>
            <div className="eb-chips" role="tablist" aria-label="Options">
              {options.map(chip)}
              {!rules.locked && <button type="button" className="eb-chip eb-chip-add" onClick={addOption} disabled={busy}>+ Option</button>}
              {general ? chip(general) : !rules.locked && <button type="button" className="eb-chip eb-chip-add" onClick={addGeneral} disabled={busy}>+ General Conditions</button>}
            </div>
          </div>}

          {layout && data.bundles !== null && (layout.list.length > 1 || data.bundles.length > 0) && (
            <BundleCard bundles={data.bundles} layout={layout} rows={splitGroups(data.groups).options} shown={shown} locked={rules.locked} busy={busy}
              onChange={changeBundle} onAdd={addBundle} onDelete={deleteBundle} />
          )}
          {target.kind === 'general' && percentCard && (
            <GcPercent key={`${target.id}|${data.gc?.[0]?.updated_at || 'new'}`} data={data} jobId={jobId} general={target} subtotal={summary.base + summary.optionsTotal}
              companyMargin={defaults.companyMarginPercent} rules={rules} busy={busy} run={structural} onRemove={removeTarget} />
          )}
          {target.kind === 'general' && oldChecklist && data.gcItems && !rules.locked && (
            <div className="eb-banner">This estimate uses the work day checklist.
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => structural(async () => {
                if (!(await askConfirm('Switch to the percentage method? The work day checklist and its price are replaced.'))) return;
                await db.saveGcPercent(jobId, gcDefaults(data, defaults.companyMarginPercent));
              })}>Switch to percentage</button>
            </div>
          )}
          {target.kind === 'general' && !percentCard && data.gc !== null && (
            <GcChecklist data={data} jobId={jobId} general={target} choices={choices} rules={rules} companyMargin={defaults.companyMarginPercent}
              busy={busy} run={structural} />
          )}
          {!(target.kind === 'general' && (percentCard || data.gc?.length)) && <div className="card" key={target.key}>
            <div className="eb-title">
              {target.kind === 'base' || target.kind === 'general' || onlyWay ? <h3>{target.label}</h3> : (
                <input className="eb-name" aria-label="Name" value={target.row.label || ''} disabled={rules.locked}
                  onChange={e => editRow(target, { label: e.target.value })} />
              )}
              {!rules.locked && target.kind !== 'base' && !onlyWay && (
                <div className="eb-actions">
                  {target.kind === 'choice' && <button type="button" className="btn btn-sm" onClick={copyThis} disabled={busy}>Copy Choice</button>}
                  {!(target.kind === 'choice' && choices.length < 2) && <button type="button" className="btn btn-sm" onClick={removeTarget} disabled={busy}>Delete</button>}
                </div>
              )}
            </div>
            {target.kind === 'choice' && (
              <div className="eb-checks">
                <label><input type="radio" name="recommended" checked={job.recommended_scope_option_id === target.id} disabled={rules.locked}
                  onChange={() => editRow(targets.find(t => t.kind === 'base') || { kind: 'base', id: job.id, key: 'base' }, { recommended_scope_option_id: target.id })} /> Recommend this Choice</label>
              </div>
            )}
            {target.kind === 'option' && (
              <div className="eb-checks">
                <label><input type="checkbox" checked={!!target.row.included} disabled={rules.locked || busy}
                  onChange={e => (scopesOn ? startSelected(e.target.checked) : editRow(target, { included: e.target.checked, default_included: e.target.checked }))} /> Recommended, starts selected (the client can change it)</label>
              </div>
            )}
            {target.kind === 'general' && <div className="eb-sub">{data.gc === null ? '' : 'Or type it by hand here. '}Charged once, whatever else is picked.</div>}
            {target.kind === 'choice' && job.recommended_scope_option_id === target.id && (
              <label className="eb-note">Why we recommend it
                <textarea rows={2} value={job.recommendation_note || ''} disabled={rules.locked}
                  onChange={e => editRow({ kind: 'base', id: job.id, key: 'base' }, { recommendation_note: e.target.value })} />
              </label>
            )}

            <h4>Scope the client reads</h4>
            <ScopeLines lines={target.row.scope_items} onChange={lines => editRow(target, { scope_items: lines })} disabled={rules.locked}
              jobId={jobId} sourceKind={target.kind === 'base' ? 'job' : target.kind === 'choice' ? 'option' : 'group'} sourceId={target.id} />

            <h4>Costs, private</h4>
            <CostLines items={items} prices={calc.lines} book={data.book} locked={rules.locked} ledger={light}
              onChange={changeItem} onDelete={deleteLine} onAdd={addLines}
              onSaveToBook={async item => {
                let note = await db.saveToPriceBook(item);
                let book = await db.loadBuilder(jobId).then(d => d.book).catch(() => null);
                // Ask once for the words the client should read with this item.
                const kept = book && db.bookMatch(book, item);
                if (kept && 'scope_text' in kept && !kept.scope_text) {
                  const words = (await askText('What should the client read when this item is on an estimate? Cancel to skip.'))?.trim();
                  if (words) {
                    try {
                      await db.persist(`price_book_items|${kept.id}`, { scope_text: words });
                      book = book.map(b => (b.id === kept.id ? { ...b, scope_text: words } : b));
                      note = 'Saved to the price book with its wording.';
                    } catch (err) {
                      note = `Saved, but not the wording: ${err.message}`;
                    }
                  }
                }
                if (book) commit({ ...dataRef.current, book });
                return note;
              }} />

            <div className="eb-grid3 eb-totals">
              <label>Margin % for this part
                <input inputMode="decimal" value={target.row.estimate_margin_percent ?? ''} placeholder={`${defaults.companyMarginPercent}`} disabled={rules.locked}
                  onChange={e => editRow(target, { estimate_margin_percent: e.target.value }, { money: true })} />
              </label>
              <label>Sales tax on materials %
                <input inputMode="decimal" value={target.row.estimate_sales_tax_percent ?? ''} placeholder={`${defaults.companyTaxPercent}`} disabled={rules.locked}
                  onChange={e => editRow(target, { estimate_sales_tax_percent: e.target.value }, { money: true })} />
              </label>
              <div className="eb-num"><span>Cost {money(calc.cost)}</span><b>{saved ? money(saved) : 'No price'}</b></div>
            </div>
            {!rules.locked && (
              <div className="eb-actions">
                <button type="button" className="btn btn-sm" onClick={lookupTax}>Look up sales tax by project ZIP</button>
                <span className="eb-sub" role="status">{taxNote}</span>
              </div>
            )}
            {differs && (
              <div className="eb-banner">
                Saved price {saved ? money(saved) : 'is empty'}. The costs work out to {money(calc.sale)}.
                {!rules.locked && (
                  <button type="button" className="btn btn-sm" onClick={() => { follows.current[target.key] = true; commit(savePrice(dataRef.current, target, calc, { force: true })); }}>
                    {rules.manualPrice ? 'Update price' : 'Use calculated price'}
                  </button>
                )}
              </div>
            )}
            {floor > 0 && calc.sale < floor && (
              <div className="eb-banner">
                Under the contract minimum of {money(floor)}.
                {!rules.locked && Math.abs(saved - floor) >= 0.005 && (
                  <button type="button" className="btn btn-sm" onClick={() => {
                    saver.queue(`job_financials|${job.id}`, { contract_price: floor });
                    saver.queue(`jobs|${job.id}`, { projected_cost: Math.round(calc.cost * 100) / 100 });
                    follows.current.base = true;
                    commit({ ...dataRef.current, contractPrice: floor });
                  }}>Set price to the minimum</button>
                )}
              </div>
            )}
          </div>}
          {target.kind === 'general' && !percentCard && data.gc?.length > 0 && !rules.locked && (
            <div className="eb-actions"><button type="button" className="btn btn-sm" onClick={removeTarget} disabled={busy}>Delete general conditions</button></div>
          )}
        </div>

        <aside className="eb-side">
          <div className="card">
            <h3>Ready to send</h3>
            <div className="eb-meter" aria-label={`${meterSteps(readiness).filter(s => s.done).length} of 4 ready`}>
              {meterSteps(readiness).map(s => <span key={s.label} className={s.done ? 'done' : ''}>{s.done ? '✓ ' : ''}{s.label}</span>)}
            </div>
            <ul className="eb-list">
              {readiness.block.map(b => <li key={b.key}>{(WORDING[b.key] || (t => t))(b.text)}</li>)}
              {readiness.ready && <li>Nothing is missing.</li>}
            </ul>
            {readiness.mention.length > 0 && <div className="eb-sub">Worth a look: {readiness.mention.map(m => m.text).join(' ')}</div>}
            <div className="eb-sub">Payment terms: {terms ? describeTerms(terms, summary.total) : 'not set'}</div>
          </div>
          {!light && <div className="card eb-total">
            <div className="eb-sub">Client total{totalNote}</div>
            <div className="eb-big">{money(summary.total)}</div>
            <div className={`eb-status ${status.level}`}>{margin === null ? status.label : `Margin ${margin.toFixed(1)}% · ${status.label}`}</div>
            {summary.savings > 0 && <div className="eb-sub">After {money(summary.savings)} bundle savings</div>}
            <div className="eb-sub">Your cost {money(cost)} · Profit {money(profit)}{summary.deposit ? ` · Deposit ${money(summary.deposit)}` : ''}</div>
            <div className="eb-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={preview}>Preview and send</button>
              <Link href={jobHref(jobId, 'scope')} className="btn btn-sm">Scope page</Link>
            </div>
          </div>}
          {light && <Link href={jobHref(jobId, 'scope')} className="lt-sh-link">Open the scope page</Link>}
          <CompareCard compare={compare} />
          <EstimateSendStatus job={job} />
          <OutsideTracking job={job} onChanged={async () => { await saver.flush(); await reload(); }} />
        </aside>
      </div>

      {light && (
        <div className="eb-dock" role="region" aria-label="Estimate total">
          <dl>
            <div className="eb-dock-total"><dt>Client total{totalNote ? <span className="eb-wide">{totalNote}</span> : ''}</dt><dd>{money(summary.total)}</dd></div>
            <div><dt>Your cost</dt><dd>{money(cost)}</dd></div>
            <div><dt>Profit</dt><dd>{money(profit)}</dd></div>
            <div className={`eb-dock-margin ${status.level}`}><dt>Margin{margin === null ? '' : <span className="eb-wide"> · {status.label}</span>}</dt><dd>{marginLine}</dd></div>
            <div><dt>Tax on materials</dt><dd>{money(bought.reduce((s, t) => s + calculate(data, t).salesTax, 0))}</dd></div>
            {summary.savings > 0 ? <div><dt>Bundle savings</dt><dd>{money(summary.savings)}</dd></div> : null}
            {summary.deposit ? <div><dt>Deposit</dt><dd>{money(summary.deposit)}</dd></div> : null}
          </dl>
          <button type="button" className="v2-btn v2-primary" onClick={preview}>{first ? `Preview and send to ${first}` : 'Preview and send'}</button>
        </div>
      )}
    </>
  );
}
