'use client';
import LossReasonPicker from '../../../components/LossReasonPicker';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../../lib/supabaseClient';
import { linkPropertyPatch, PROPERTY_ADDRESS_COLUMNS } from '../../../lib/propertyAddress';
import { useRequireAuth } from '../../../lib/useAuth';
import AppShell from '../../../components/AppShell';
import Breadcrumb from '../../../components/Breadcrumb';
import BottomSheet from '../../../components/BottomSheet';
import JobSidebar from '../../../components/JobSidebar';
import { buildQuickActions } from '../../../components/JobQuickActions';
import JobStageOverview from '../../../components/JobStageOverview';
import PhotoGallery from '../../../components/PhotoGallery';
import InternalUpdatesPanel from '../../../components/InternalUpdatesPanel';
import JobCostSummary from '../../../components/JobCostSummary';
import DrawsCard from '../../../components/DrawsCard';
import ReceiptsCard from '../../../components/ReceiptsCard';
import WorkOrdersCard from '../../../components/WorkOrdersCard';
import JobRfpsPanel from '../../../components/JobRfpsCard';
import PortalAccessCard from '../../../components/PortalAccessCard';
import EstimateTab from '../../../components/EstimateTab';
import { assignNextProjectNumber } from '../../../lib/assignProjectNumber';
import ContractMinimumBanner from '../../../components/ContractMinimumBanner';
import { useContractMinimum } from '../../../lib/contractMinimum';
import { fmtMoney } from '../../../lib/format';
import JobMaterialSelectionsPanel from '../../../components/JobMaterialSelectionsPanel';
import ProjectMilestonesCard from '../../../components/ProjectMilestonesCard';
import EmailThreadCard from '../../../components/EmailThreadCard';
import { cacheJobPatch, getCachedJob } from '../../../lib/offlineDb';
import MapLinkMenu from '../../../components/MapLinkMenu';
import { STAGE_ORDER, STAGE_LABELS, phaseForStage, contractPathFor, formattedProjectNumber, isOpportunity } from '../../../lib/constants';
import { OverviewIcon, CalculatorIcon, JobDashboardIcon, InvoiceIcon, PhotosIcon, SketchIcon, MaterialSelectionsTabIcon, MessagesIcon, UpdatesTabIcon, PlusIcon, WorkOrderIcon } from '../../../components/icons';

// Sub-nav restructure Part 2 (Sep 2026): this file used to also define
// the 12 card components below directly — now each lives in its own
// file under components/, imported here like everything else. Same
// behavior, same props, nothing moved data-wise; this just makes it
// possible to open "the Scope tab" without wading through 1,500+
// unrelated lines to find it.
import JobMessagesCard from '../../../components/JobMessagesCard';
import ReviewRequestCard from '../../../components/ReviewRequestCard';
import IssuedDocumentsCard from '../../../components/IssuedDocumentsCard';
import NotificationSettingsCard from '../../../components/NotificationSettingsCard';
import CustomerInfoCard from '../../../components/CustomerInfoCard';
import ProjectInfoCard from '../../../components/ProjectInfoCard';
import ScopeCard from '../../../components/ScopeCard';
import ScopesNotice from '../../../components/builder/ScopesNotice';
import EstimateSetupCard from '../../../components/EstimateSetupCard';
import EstimateActivityCard from '../../../components/EstimateActivityCard';
import { useSettings } from '../../../lib/useSettings';
import { draftInvoices } from '../../../lib/jobApprove';
import OutsideTracking from '../../../components/OutsideTracking';
import { hasClientContract } from '../../../lib/outsideContract';
import { buildRows } from '../../../lib/jobBoard';
import { stageLabel, displayStage } from '../../../lib/redesign/stages';
import ScheduleCard from '../../../components/ScheduleCard';
import NewEventModal from '../../../components/NewEventModal';
import ScheduleDelayCard from '../../../components/ScheduleDelayCard';
import ScheduleRiskBadge from '../../../components/ScheduleRiskBadge';
import PriceCard from '../../../components/PriceCard';
import TermsCard from '../../../components/TermsCard';
import ChangeOrdersCard from '../../../components/ChangeOrdersCard';
import UpdatesCard from '../../../components/UpdatesCard';
import InvoiceCard from '../../../components/InvoiceCard';
import ReadyToInvoiceCard from '../../../components/ReadyToInvoiceCard';
import BudgetCard from '../../../components/BudgetCard';
import PayAppsCard from '../../../components/PayAppsCard';
import LienWaiversCard from '../../../components/LienWaiversCard';
import PunchItemsPanel from '../../../components/PunchItemsPanel';
import WarrantyCard from '../../../components/WarrantyCard';
import BlackoutDatesCard from '../../../components/BlackoutDatesCard';
import PlansPanel from '../../../components/PlansPanel';
import { normalizeJobLink, JOB_DESTINATIONS, stageLanding, stageTab, billingDestination } from '../../../lib/links';
import { attachCost } from '../../../lib/costFields';
import { askConfirm, askText } from '../../../lib/dialogs';
import { useStaffAuth } from '../../../lib/staffAuthContext';
import JobHoldCard from '../../../components/JobHoldCard';
import { JobHeader, JobRail, AreaTabs } from '../../../components/v2/JobFrame';
import { useTimeline, NextUpCard, MoneySection, Composer, Timeline, JobContext } from '../../../components/v2/JobHome';
import { useLayout } from '../../../lib/useLayout';
import { useBoard } from '../../../lib/useBoard';
import { isHome, notYet, areaFor } from '../../../lib/jobRail';
import EstimateSendStatus from '../../../components/EstimateSendStatus';
import { useEstimateBuilderSettings } from '../../../lib/useEstimateBuilderSettings';
import LoadingScreen from '../../../components/LoadingScreen';

// What the "+" button (phone) and the Quick actions menu (computer) offer, in this
// order. One flat list, not regrouped by the stage the job is in.
// Each entry names an action from buildQuickActions (components/JobQuickActions.js)
// so gating (who may send an RFP, which actions wait for approval) stays there.
const FAB_ACTIONS = [
  ['internal', 'Create Internal Update'],
  ['rfp', 'Create RFP'],
  ['job-cost', 'Add Job Cost/Receipt'],
  ['update', 'Post Project Update'],
  ['schedule-item', 'Add New Visit'],
  ['change-order', 'Create Change Order'],
  ['draw', 'Create New Invoice'],
  ['waiver', 'Request Lien Waiver'],
  ['work-order', 'Create New Work Order'],
  ['photos', 'Add Photos'],
];

// Job page structure (Oct 2026): tabs follow the life of a project instead
// of the feature that produced the data.
//   Sell      winning the work   - scope, cost, pricing, plans
//   Plan      getting ready      - budget, material selections, work orders
//   Build     doing the work     - updates, change orders, job costs, draws, pay apps, waivers
//   Closeout  finishing up       - punch list, warranty, final invoice, review request
// plus tabs that matter at every stage (Overview, Schedule, Photos,
// Documents, Messages). A job opens on the tab for the stage it is in; the
// other stage tabs stay one click away because plans change mid-project.
//
// Each group's first section is its overview page (`hidden`: the sidebar
// reaches it through the group name instead of listing it again).
//
// A tab can offer `sections` for content that is related but distinct
// enough to want its own toggle. Every link into this page goes through
// lib/links.js (JOB_DESTINATIONS), which is checked against this array at
// build time (scripts/check-link-destinations.mjs) - add a section here and
// a destination there, and old URLs are handled by normalizeJobLink().
const TABS = [
  {
    key: 'Overview', label: 'Overview', icon: OverviewIcon, group: 'home',
    sections: [
      { key: 'summary', label: 'Summary', hidden: true },
      { key: 'customer', label: 'Customer' },
      { key: 'financials', label: 'Financials' },
    ],
  },
  {
    key: 'Sell', label: 'Sell', icon: CalculatorIcon, group: 'stage',
    sections: [
      { key: 'overview', label: 'Overview', hidden: true },
      { key: 'scope', label: 'Scope' },
      { key: 'cost', label: 'Cost' },
      { key: 'pricing', label: 'Pricing' },
    ],
  },
  {
    key: 'Plan', label: 'Plan', icon: MaterialSelectionsTabIcon, group: 'stage',
    sections: [
      { key: 'overview', label: 'Overview', hidden: true },
      { key: 'budget', label: 'Budget' },
      { key: 'approved', label: 'Approved Materials' },
      { key: 'all', label: 'Selection Sheets' },
      { key: 'work_orders', label: 'Work Orders' },
    ],
  },
  {
    key: 'Build', label: 'Build', icon: WorkOrderIcon, group: 'stage',
    sections: [
      { key: 'overview', label: 'Overview', hidden: true },
      { key: 'updates', label: 'Project Updates' },
      { key: 'internal', label: 'Internal Updates' },
      { key: 'change_orders', label: 'Change Orders' },
      { key: 'job_costs', label: 'Job Costs' },
      { key: 'draws', label: 'Draws' },
      { key: 'pay_apps', label: 'Pay Apps' },
      { key: 'waivers', label: 'Lien Waivers' },
    ],
  },
  {
    key: 'Closeout', label: 'Closeout', icon: InvoiceIcon, group: 'stage',
    sections: [
      { key: 'overview', label: 'Overview', hidden: true },
      { key: 'punch', label: 'Punch List' },
      { key: 'warranty', label: 'Warranty' },
      { key: 'invoice', label: 'Final Invoice' },
      { key: 'review', label: 'Review Request' },
    ],
  },
  { key: 'Schedule', label: 'Schedule', icon: JobDashboardIcon, group: 'always' },
  { key: 'Photos', label: 'Photos', icon: PhotosIcon, group: 'always' },
  { key: 'Sketch', label: 'Sketch', icon: SketchIcon, group: 'always' },
  { key: 'Documents', label: 'Documents', icon: UpdatesTabIcon, group: 'always' },
  {
    key: 'Messages', label: 'Messages', icon: MessagesIcon, group: 'always',
    sections: [
      { key: 'messages', label: 'Customer Messages' },
      { key: 'email', label: 'Email' },
    ],
  },
];

export default function JobDetailPage() {
  const { session, loading, role } = useRequireAuth();
  const { id } = useParams();
  const router = useRouter();

  const [job, setJob] = useState(null);
  // Remounts the estimate editors after a kit or copied estimate writes to the job.
  const [estimateRev, setEstimateRev] = useState(0);
  const estimateBuilder = useEstimateBuilderSettings();
  const { settings } = useSettings();
  const [updates, setUpdates] = useState([]);
  const [changeOrders, setChangeOrders] = useState([]);
  const [flash, setFlash] = useState('');
  const minStatus = useContractMinimum(job);
  const staff = useStaffAuth();
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState('');
  const [closingLost, setClosingLost] = useState(false);
  const [lossReasonText, setLossReasonText] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [offlineViewing, setOfflineViewing] = useState(null); // null | { cachedAt }
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [isMobile, setIsMobile] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [rfpPanelOpen, setRfpPanelOpen] = useState(false);
  const [scheduleItemOpen, setScheduleItemOpen] = useState(false);
  const [scheduleRev, setScheduleRev] = useState(0);
  // The new layout: header, rail of things and a Home with the next step.
  const layout = useLayout();
  const [tick, setTick] = useState(0);
  const board = useBoard(layout.on ? session : null, id);
  // Worked out from the job on screen, so a change shows at once.
  const row = useMemo(() => {
    if (!board.data || !job) return board.rows?.[0] || null;
    const jobs = board.data.jobs.map(j => (j.id === job.id ? { ...j, ...job } : j));
    return buildRows({ ...board.data, jobs }, { today: board.today })[0] || null;
  }, [board.data, board.rows, board.today, job]);
  const timeline = useTimeline(layout.on ? job : null, tick);
  const refreshHome = () => { setTick(t => t + 1); board.reload(); loadJob(); };

  useEffect(() => {
    function goOnline() { setIsOnline(true); }
    function goOffline() { setIsOnline(false); }
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    function checkSize() { setIsMobile(window.innerWidth < 900); }
    checkSize();
    window.addEventListener('resize', checkSize);
    return () => window.removeEventListener('resize', checkSize);
  }, []);
  const [tab, setTab] = useState('Overview');
  const [section, setSection] = useState(null);
  // Overview > Customer has two views: the customer's details, and their
  // portal access and notification settings. Kept out of TABS because it is a
  // switch inside one section, not a section of its own (see `view` in lib/links.js).
  const [customerView, setCustomerView] = useState('details');
  // Landing: a job opens on the tab for its current stage unless the URL
  // names a destination. These refs carry what the URL said until the job
  // has loaded and we know its stage.
  const urlNamedTabRef = useRef(false);
  const billingPendingRef = useRef(false);
  const landedRef = useRef(false);
  // Which destination should open with its "new" form already showing
  // (set by Quick actions or a ?new=1 link; cleared by any other navigation).
  const [autoOpen, setAutoOpen] = useState(null);
  const ownQueries = useRef(new Set()); // addresses this page wrote itself

  // Central place to change tabs so section always lands somewhere valid:
  // explicit section if given, else that tab's first section, else none.
  // Also keeps the URL in sync (?tab=&section=) — this used to only set
  // local state, so refreshing (or bookmarking/sharing a link) while on
  // any tab besides Overview always landed back on Overview, since the
  // URL never actually reflected where you'd navigated to.
  const goToTab = useCallback((tabKey, sectionKey, view) => {
    const target = TABS.find(t => t.key === tabKey);
    if (!target) return;
    const resolvedSection = sectionKey || target.sections?.[0]?.key || null;
    const resolvedView = tabKey === 'Overview' && resolvedSection === 'customer' && view === 'portal' ? 'portal' : null;
    setTab(tabKey);
    setSection(resolvedSection);
    setCustomerView(resolvedView || 'details');
    setAutoOpen(null);
    syncUrl(tabKey, resolvedSection, resolvedView);
  }, []);

  // Same idea, for switching sections within a tab (e.g. Financials'
  // Invoicing/Receipts sub-nav) without changing the tab itself.
  const goToSection = useCallback((sectionKey) => {
    setSection(sectionKey);
    setCustomerView('details');
    setAutoOpen(null);
    syncUrl(tab, sectionKey, null);
  }, [tab]);

  // Switches between the two views inside Overview > Customer.
  const goToCustomerView = useCallback((view) => {
    setCustomerView(view);
    syncUrl('Overview', 'customer', view === 'portal' ? 'portal' : null);
  }, []);

  // Navigate by destination name (see JOB_DESTINATIONS in lib/links.js), so
  // nothing in this file needs to know which tab a feature lives under.
  const goDest = useCallback((destination) => {
    const d = JOB_DESTINATIONS[destination];
    if (d) goToTab(d.tab, d.section, d.view);
  }, [goToTab]);

  // Same, but the destination opens with its "new ..." form ready to fill in.
  const goCreate = useCallback((destination) => {
    goDest(destination);
    setAutoOpen(destination);
  }, [goDest]);

  function syncUrl(tabKey, sectionKey, view) {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.set('tab', tabKey);
    params.delete('new');
    if (sectionKey) params.set('section', sectionKey); else params.delete('section');
    if (view) params.set('view', view); else params.delete('view');
    const next = params.toString();
    if (next === window.location.search.slice(1)) return;
    ownQueries.current.add(next);
    router.replace(`${window.location.pathname}?${next}`, { scroll: false });
  }

  // Goes where the address says.
  function openFromUrl(query) {
    const params = new URLSearchParams(query);
    // normalizeJobLink forgives case and retired section names, so old
    // bookmarks (?tab=schedule, section=proposals) land somewhere real
    // instead of being silently ignored.
    const target = normalizeJobLink(TABS, params.get('tab'), params.get('section'), params.get('view'));
    if (target) {
      urlNamedTabRef.current = true;
      billingPendingRef.current = target.stageAware === 'billing';
      goToTab(target.tab, target.section, target.view);
      // ?new=1 (jobHref(id, dest, { new: 1 })) opens that destination's create form.
      if (params.get('new')) {
        const resolved = target.section || TABS.find(t => t.key === target.tab)?.sections?.[0]?.key || null;
        const name = Object.keys(JOB_DESTINATIONS).find(k => JOB_DESTINATIONS[k].tab === target.tab && (JOB_DESTINATIONS[k].section || null) === resolved && (JOB_DESTINATIONS[k].view || null) === (target.view || null));
        if (name) setAutoOpen(name);
      }
    }
  }

  useEffect(() => { openFromUrl(window.location.search); }, [goToTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // A link to another part of this same job (a Next up button, for one) only
  // changes the address, so follow it here. Changes this page made are skipped.
  const query = useSearchParams().toString();
  const seenQuery = useRef(query);
  useEffect(() => {
    if (seenQuery.current === query) return;
    seenQuery.current = query;
    if (ownQueries.current.delete(query)) return;
    ownQueries.current.clear();
    openFromUrl(query);
    window.scrollTo(0, 0);
    document.querySelector('.v2-content, .shell-content')?.scrollTo(0, 0);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once the job has loaded: land on the right spot for its stage (unless
  // the URL asked for somewhere specific), and settle old "billing" links
  // onto draws or the final invoice depending on where the job is now.
  useEffect(() => {
    if (!job || landedRef.current) return;
    landedRef.current = true;
    if (billingPendingRef.current) {
      billingPendingRef.current = false;
      goDest(billingDestination(job.stage));
      return;
    }
    if (urlNamedTabRef.current) return;
    const landing = layout.on ? { tab: 'Overview', section: 'summary' } : stageLanding(job.stage);
    goToTab(landing.tab, landing.section);
  }, [job, goToTab, goDest, layout.on]);

  // A tab can disappear out from under the current selection — e.g. the
  // job just got approved and Financials was hidden while it was still
  // an opportunity. Land somewhere valid instead of a blank pane.
  useEffect(() => {
    if (!job) return;
    const current = TABS.find(t => t.key === tab);
    if (!current) {
      goToTab('Overview');
    } else if (current.sections && !current.sections.some(s => s.key === section)) {
      setSection(current.sections[0].key);
      setCustomerView('details');
    }
  }, [job, tab, section, goToTab]);

  // Financial fields (contract_price, invoice_amount, invoice_status) live
  // in job_financials, not on jobs itself — split out so RLS can hide them
  // from field crew while everything else about the job stays visible.
  // Merged back onto the same job object here so every existing read of
  // job.contract_price etc. elsewhere in this file keeps working as-is.
  const FINANCIAL_FIELDS = ['contract_price', 'invoice_amount', 'invoice_status'];

  const loadJob = useCallback(async () => {
    try {
      const [{ data, error }, { data: financials }] = await Promise.all([
        supabase.from('jobs').select('*').eq('id', id).single(),
        supabase.from('job_financials').select('contract_price, invoice_amount, invoice_status, priced_at').eq('job_id', id).maybeSingle(),
      ]);
      if (error || !data) throw error || new Error('Job not found');
      const merged = { ...(await attachCost('job', data)), ...financials };
      setJob(merged);
      setOfflineViewing(null);
      cacheJobPatch(id, { job: merged });
    } catch (err) {
      // Could be genuinely missing, or could just be offline — a fetch
      // to Supabase failing outright (no response at all) looks
      // different from Postgres cleanly saying "no rows," so only fall
      // back to cache when it looks like a network failure, and only
      // declare not-found when there's no cache to fall back to either.
      const cached = await getCachedJob(id);
      if (cached?.data?.job) {
        setJob(cached.data.job);
        setOfflineViewing({ cachedAt: cached.cachedAt });
      } else {
        setNotFound(true);
      }
    }
  }, [id]);

  const loadUpdates = useCallback(async () => {
    const { data } = await supabase.from('job_updates').select('*').eq('job_id', id).eq('is_internal', false).order('update_date', { ascending: false });
    if (data) setUpdates(data);
  }, [id]);

  const loadChangeOrders = useCallback(async () => {
    const { data } = await supabase.from('change_orders').select('*').eq('job_id', id).order('co_date', { ascending: false });
    if (data) setChangeOrders(data);
  }, [id]);

  useEffect(() => {
    if (!session) return;
    loadJob();
    loadUpdates();
    loadChangeOrders();

    const channel = supabase
      .channel(`job-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs', filter: `id=eq.${id}` }, loadJob)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_financials', filter: `job_id=eq.${id}` }, loadJob)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_updates', filter: `job_id=eq.${id}` }, loadUpdates)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'change_orders', filter: `job_id=eq.${id}` }, loadChangeOrders)
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [session, id, loadJob, loadUpdates, loadChangeOrders]);

  function flashSaved() {
    setFlash('Saved');
    setTimeout(() => setFlash(''), 1500);
  }

  // Project numbers are normally assigned when the job is created. This is
  // the recovery path for a job past Approved that somehow has none, shown
  // as a fix-it banner rather than something to chase down in the database.
  async function fixMissingProjectNumber() {
    try {
      // assignNextProjectNumber writes the number to this row itself (and
      // retries on a collision), so there is nothing further to save here.
      await assignNextProjectNumber(id, job.project_type === 'commercial' ? 'commercial' : 'residential');
      flashSaved();
    } catch (err) {
      setFlash(`Could not assign a project number: ${err.message}`);
      setTimeout(() => setFlash(''), 8000);
    }
  }

  // Linking a property fills in the project address when the job has none.
  async function linkProperty(propertyId) {
    if (!propertyId) return saveJob({ property_id: propertyId });
    const { data: property, error } = await supabase.from('properties').select(PROPERTY_ADDRESS_COLUMNS).eq('id', propertyId).maybeSingle();
    if (error || !property) return saveJob({ property_id: propertyId });
    return saveJob(linkPropertyPatch(job, property));
  }

  async function saveJob(patch) {
    if (!isOnline) {
      // Deliberately not attempting the network call at all — this isn't
      // queued anywhere the way Field Log entries are, so a failed save
      // here would otherwise look identical to a successful one (the
      // form still shows what you typed either way). Blocking outright
      // and saying so clearly beats a save that silently doesn't happen.
      setFlash("You're offline — this can't be saved right now. Your edit is still showing here, but it has NOT been saved. Reconnect and save again.");
      setTimeout(() => setFlash(''), 10000);
      return false;
    }

    const jobPatch = {};
    const financialsPatch = {};
    for (const [key, value] of Object.entries(patch)) {
      (FINANCIAL_FIELDS.includes(key) ? financialsPatch : jobPatch)[key] = value;
    }

    if (Object.keys(jobPatch).length > 0) {
      const { error } = await supabase.from('jobs').update(jobPatch).eq('id', id);
      if (error) {
        setFlash(`Save failed: ${error.message}`);
        setTimeout(() => setFlash(''), 6000);
        return false;
      }
    }
    if (Object.keys(financialsPatch).length > 0) {
      const { error } = await supabase.from('job_financials').update(financialsPatch).eq('job_id', id);
      if (error) {
        setFlash(`Save failed: ${error.message}`);
        setTimeout(() => setFlash(''), 6000);
        return false;
      }
    }
    flashSaved();
    // Merge locally rather than depending solely on the jobs realtime
    // channel — this is the single most-used save path in the app, so
    // it's worth not leaving it dependent on realtime at all.
    setJob(prev => ({ ...prev, ...patch }));
    return true;
  }

  async function advanceStage() {
    const idx = STAGE_ORDER.indexOf(job.stage);
    if (idx === -1 || idx >= STAGE_ORDER.length - 1) return;
    const next = STAGE_ORDER[idx + 1];
    // An owner can override the minimum right here. The override is saved in the
    // same write as the approval; the database checks that it is an owner.
    let override = null;
    if (next === 'approved' && minStatus.needsOverride) {
      const under = `Under the ${minStatus.kind} contract minimum (${fmtMoney(minStatus.price)} vs ${fmtMoney(minStatus.minimum)}).`;
      if (staff.role !== 'owner') {
        setFlash(`${under} An owner must override it before this can be approved.`);
        setTimeout(() => setFlash(''), 8000);
        return;
      }
      const reason = await askText(`${under}${minStatus.price > 0 ? '' : ' This job has no price, so no invoices will be created.'}\n\nOverride the minimum and approve the job? Add a reason if you like, then press OK.`);
      if (reason === null) return;
      override = {
        min_override_at: new Date().toISOString(),
        min_override_by: staff.fullName || staff.email || 'Owner',
        min_override_price: minStatus.price,
        min_override_note: reason.trim() || null,
      };
    }
    // The new layout has its own stage names. Where two old stages share one,
    // the old names are the only way to tell them apart.
    const newName = stage => stageLabel(displayStage(stage));
    const useNew = layout.on && newName(job.stage) !== newName(next);
    const names = useNew ? [newName(job.stage), newName(next)] : [STAGE_LABELS[job.stage], STAGE_LABELS[next]];
    if (!override && !(await askConfirm(`Move this job from ${names[0]} to ${names[1]}?`))) return;

    const patch = { stage: next, ...(next === 'approved' && !job.approved_at ? { approved_at: new Date().toISOString() } : {}), ...override };

    if (next === 'approved' && !job.project_number) {
      try {
        // Writes project_number to this row directly (with its own
        // collision retry) before stage/approved_at change, so a job is
        // never moved to Approved without a number attached.
        await assignNextProjectNumber(id, job.project_type === 'commercial' ? 'commercial' : 'residential');
      } catch (err) {
        setFlash(`Could not assign a project number: ${err.message}. Stage was not changed. Try again.`);
        setTimeout(() => setFlash(''), 8000);
        return; // never advance the stage without a project number
      }
    }
    if (!(await saveJob(patch))) return;

    if (next === 'approved' && job.contract_price) {
      try {
        await draftInvoices(supabase, job, job.contract_price, settings);
      } catch (err) {
        setFlash(`The job was approved, but the invoices were not created: ${err.message}`);
      }
    }
    refreshHome();
  }

  async function invitePortal() {
    const recipientEmail = job.customer_email || job.billing_email || '';
    if (!recipientEmail) { setInviteResult('Add a contact email before inviting the customer.'); return; }
    setInviting(true);
    setInviteResult('');
    // Sends a real activation invite — "create your account" with a
    // password, not a plain magic-link sign-in — the same flow used for
    // newly created jobs. Idempotent: a no-op (and no duplicate email) if
    // this customer already activated an account on another job.
    const { data: { session: adminSession } } = await supabase.auth.getSession();
    const res = await fetch('/api/portal/create-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accessToken: adminSession?.access_token,
        email: recipientEmail,
        customerName: job.customer_name,
        jobId: id,
      }),
    });
    const data = await res.json();
    setInviting(false);
    if (!res.ok) {
      setInviteResult(data.error || 'Failed to send invite.');
    } else if (data.alreadyActivated) {
      setInviteResult(`${recipientEmail} already has an active portal account — nothing to send.`);
    } else {
      setInviteResult(`Activation invite sent to ${recipientEmail}.`);
      await saveJob({ portal_invited_at: new Date().toISOString() });
    }
  }

  async function deleteJob() {
    if (!(await askConfirm('Permanently delete this job and everything scheduled on it? This cannot be undone.'))) return;
    const { error } = await supabase.from('jobs').delete().eq('id', id);
    if (error) {
      setFlash(`Delete failed: ${error.message}`);
      setTimeout(() => setFlash(''), 8000);
      return;
    }
    router.push('/jobs');
  }

  // Closing an opportunity as lost before it's ever Approved — a real
  // terminal stage (with its own DB constraint entry, migration 069)
  // rather than just hiding the record, so it stays visible/filterable
  // in the Job Tracker instead of disappearing. Mirrors the same
  // reason-prompt pattern already used for leads in the Sales pipeline.
  async function confirmCloseLost() {
    await saveJob({
      stage: 'lost',
      stage_before_lost: job.stage,
      lost_at: new Date().toISOString(),
      loss_reason: lossReasonText.trim() || null,
    });
    setClosingLost(false);
    setLossReasonText('');
  }

  async function reopenLost() {
    const restoreTo = job.stage_before_lost && STAGE_ORDER.includes(job.stage_before_lost) ? job.stage_before_lost : 'new';
    if (!(await askConfirm(`Reopen this opportunity? It will move back to ${STAGE_LABELS[restoreTo]}.`))) return;
    await saveJob({ stage: restoreTo, stage_before_lost: null });
  }

  if (loading || !session) return <LoadingScreen />;
  if (notFound) return <div className="container">Job not found. <Link href="/jobs">Back to Overview</Link></div>;
  if (!job) return null;

  const activeTabDef = TABS.find(t => t.key === tab) || TABS[0];
  const currentStageTab = stageTab(job.stage);

  const afterOpportunity = phaseForStage(job.stage) !== 'opportunity';
  const inFieldPhase = ['active', 'completed', 'invoiced', 'paid'].includes(job.stage);
  const isDone = ['completed', 'invoiced', 'paid'].includes(job.stage);
  const quickGroups = buildQuickActions({
    job, role, stageTab: currentStageTab, afterOpportunity, inFieldPhase, isDone,
    inviting, go: goDest, create: goCreate, push: (href) => router.push(href),
    onRfp: () => setRfpPanelOpen(true), onInvite: invitePortal,
    onAddScheduleItem: () => setScheduleItemOpen(true),
  });
  const allQuickItems = quickGroups.flatMap(g => g.items);
  const fabItems = FAB_ACTIONS
    .map(([key, label]) => { const item = allQuickItems.find(i => i.key === key); return item ? { ...item, label } : null; })
    .filter(Boolean);

  // "Plan / Budget": where you are, shown above the title on a computer and
  // on the Sections bar on a phone.
  const activeSectionDef = activeTabDef.sections?.find(sec => sec.key === section);
  const locationLabel = activeSectionDef ? `${activeTabDef.label} / ${activeSectionDef.label}` : activeTabDef.label;
  const lastStage = STAGE_ORDER[STAGE_ORDER.length - 1];
  const canAdvance = STAGE_ORDER.includes(job.stage) && job.stage !== lastStage;
  const advanceLabel = canAdvance ? STAGE_LABELS[STAGE_ORDER[STAGE_ORDER.indexOf(job.stage) + 1]] : '';
  const jobNav = (variant, after) => (
    <JobSidebar
      job={job}
      tabs={TABS}
      tab={tab}
      section={section}
      currentStageTab={currentStageTab}
      variant={variant}
      quickItems={variant === 'sidebar' ? fabItems : undefined}
      onAdvance={variant === 'sidebar' && canAdvance ? advanceStage : undefined}
      advanceLabel={advanceLabel}
      onSelect={(tabKey, sectionKey) => { goToTab(tabKey, sectionKey); if (after) after(); }}
    />
  );
  const v2 = layout.on;
  const home = v2 && isHome(tab, section);
  const area = v2 ? areaFor(tab, section) : null;
  const invoices = board.data?.invoices || [];
  const price = Number(job.contract_price) || 0;
  const cost = Number(job.projected_cost) || 0;
  const nextInvoice = invoices.find(i => i.status !== 'paid');
  const money = {
    price,
    margin: price > 0 && cost > 0 ? ((price - cost) / price) * 100 : null,
    paid: invoices.filter(i => i.status === 'paid').reduce((sum, i) => sum + (Number(i.amount) || 0), 0),
    next: nextInvoice ? `${fmtMoney(nextInvoice.amount)}${nextInvoice.description ? `, ${nextInvoice.description}` : ''}` : '',
  };
  const canLose = ['new', 'inspected', 'proposal_delivered'].includes(job.stage);
  const nextStage = canAdvance ? STAGE_ORDER[STAGE_ORDER.indexOf(job.stage) + 1] : null;
  const menuName = nextStage && stageLabel(displayStage(nextStage)) !== stageLabel(displayStage(job.stage)) ? stageLabel(displayStage(nextStage)) : advanceLabel;
  const statusMenu = [
    canAdvance && { label: `Move to ${v2 ? menuName : advanceLabel}`, run: advanceStage },
    canLose && { label: 'Mark lost', run: () => { goToTab('Overview', 'summary'); setClosingLost(true); setLossReasonText(''); } },
    job.stage === 'lost' && { label: 'Reopen', run: reopenLost },
    { label: 'Job details', run: () => { goToTab('Overview', 'summary'); setTimeout(() => document.getElementById('job-details')?.scrollIntoView({ behavior: 'smooth' }), 80); } },
    { label: 'Delete job', danger: true, run: deleteJob },
  ].filter(Boolean);
  async function inviteWithCheck() {
    const to = job.customer_email || job.billing_email;
    if (to && !(await askConfirm(`Send a portal invite to ${to}?`))) return;
    await invitePortal();
    board.reload();
  }

  return (
    <AppShell sidebar={jobNav('sidebar')}>
      <div className={v2 ? 'container lt lt-job' : 'container'}>
        {isMobile && !v2 && <Breadcrumb href="/jobs" label="Back to Overview" />}
        {v2 && (
          <>
            <JobRail job={job} tab={tab} section={section} facts={row?.facts} extra={timeline.counts} onSelect={goToTab} />
            <JobHeader job={job} row={row} menu={statusMenu} onMessage={() => goDest('messages')} onPhoto={() => goDest('photos')} />
            {flash && <div className="lt-note" role="status">{flash}</div>}
            {home && <NextUpCard job={job} step={row?.step} ready={!!board.rows || !!board.error} builder={estimateBuilder.on} today={board.today} email={session.user.email} onChanged={refreshHome} />}
          </>
        )}
        <JobHoldCard jobId={id} session={session} />

        {offlineViewing && (
          <div className="sync-badge sync-badge-offline">
            Offline — showing cached data from{' '}
            {new Date(offlineViewing.cachedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.
            Editing is unavailable until you're back online.
          </div>
        )}

        {!offlineViewing && !isOnline && (
          <div className="sync-badge sync-badge-offline">
            You're currently offline. Everything on this page is still viewable, but edits won't be saved until you reconnect.
          </div>
        )}

        <ContractMinimumBanner job={job} status={minStatus} onJobPatch={patch => setJob(prev => ({ ...prev, ...patch }))} />

        {!isOpportunity(job) && !job.project_number && (
          <div className="card" style={{ borderColor: '#c0524f', marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ fontSize: 13 }}>
                <b style={{ color: '#c0524f' }}>This job is past Approved but never got a Project Number.</b>
                <div style={{ color: 'var(--ink-soft)', fontSize: 12, marginTop: 2 }}>That shouldn't happen — click to assign one now.</div>
              </div>
              <button className="btn btn-primary btn-sm" onClick={fixMissingProjectNumber}>Assign Project Number Now</button>
            </div>
          </div>
        )}

        {!v2 && (isMobile || flash || (job.stage === 'lost' && job.loss_reason)) && (
        <div className="top-actions">
          <div>
            {isMobile && (<>
            <h2 style={{ margin: '0 0 4px', color: 'var(--heading)' }}>{formattedProjectNumber(job)} — {job.customer_name || 'Unnamed customer'}</h2>
            {job.property_name && <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{job.property_name}</div>}
            {job.project_address && (
              <MapLinkMenu
                address={job.project_address}
                style={{ fontSize: 12.5, color: 'var(--ink-soft)', textDecoration: 'none', display: 'inline-block', marginBottom: 4 }}
                onMouseOver={e => e.currentTarget.style.textDecoration = 'underline'}
                onMouseOut={e => e.currentTarget.style.textDecoration = 'none'}
              >
                📍 {job.project_address}
              </MapLinkMenu>
            )}
            <div>
              <span className={`badge badge-${job.stage}`}>{STAGE_LABELS[job.stage]}</span>
              {flash && <span className="saved-flash">{flash}</span>}
            </div>
            </>)}
            {!isMobile && flash && <div><span className="saved-flash">{flash}</span></div>}
            {job.stage === 'lost' && job.loss_reason && (
              <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 4 }}>Loss reason: {job.loss_reason}</div>
            )}
          </div>
        </div>
        )}

        {isMobile && !v2 && (
          <>
            <button
              type="button"
              className="job-fab"
              aria-label="Quick actions"
              onClick={() => setFabOpen(true)}
            >
              <PlusIcon width={24} height={24} />
            </button>
            <BottomSheet open={fabOpen} onClose={() => setFabOpen(false)} title="Quick actions">
              {fabItems.map(item => (
                <button key={item.key} type="button" className="more-sheet-link" disabled={item.disabled} onClick={() => { setFabOpen(false); item.run(); }}>
                  {item.label}
                </button>
              ))}
            </BottomSheet>
          </>
        )}

        {(role === 'owner' || role === 'estimator') && (
          <JobRfpsPanel open={rfpPanelOpen} onClose={() => setRfpPanelOpen(false)} jobId={id} session={session} projectAddress={job.project_address} />
        )}

        <NewEventModal
          open={scheduleItemOpen}
          onClose={() => setScheduleItemOpen(false)}
          title="Add to schedule"
          defaultEventType={['new', 'inspected', 'proposal_delivered'].includes(job.stage) ? 'bid_walk' : 'site_visit'}
          job={job}
          onCreated={() => { setScheduleRev(r => r + 1); refreshHome(); }}
          lockedJobId={id}
          lockedJobLabel={job.project_address || job.customer_name || formattedProjectNumber(job)}
        />

        {inviteResult && (
          <div style={{ fontSize: 12.5, marginTop: -10, marginBottom: 14, color: inviteResult.startsWith('Invite sent') ? '#3a6b45' : '#a13f3f' }}>
            {inviteResult}
          </div>
        )}
        {/* In the new layout Home is two columns: the page and the details beside
            it. In the old one these wrappers do nothing. */}
        <div className={v2 ? `v2-job ${home ? 'home' : ''}` : undefined}>
          <div className={v2 ? 'v2-job-main' : undefined}>
          {v2 && (
            <>
              <AreaTabs job={job} tab={tab} section={section} onSelect={goToTab} />
              {notYet(area.key, job) && <div className="lt-note">{notYet(area.key, job)}</div>}
              {home && (
                <>
                  {job.stage === 'lost' && job.loss_reason && <div className="lt-note">Lost: {job.loss_reason}</div>}
                  {closingLost && (
                    <div className="card">
                      <h3>Why was it lost?</h3>
                      <LossReasonPicker value={lossReasonText} onChange={setLossReasonText} />
                      <div className="section-actions">
                        <button type="button" className="btn btn-primary btn-sm" onClick={confirmCloseLost}>Save and mark lost</button>
                        <button type="button" className="btn btn-sm" onClick={() => setClosingLost(false)}>Cancel</button>
                      </div>
                    </div>
                  )}
                  <MoneySection job={job} money={money} tick={board.data} onOpen={() => goDest('scope')} />
                  <OutsideTracking job={job} onChanged={refreshHome} />
                  <Timeline jobId={id} items={timeline.items} failed={timeline.failed} />
                  <Composer job={job} email={session.user.email} won={afterOpportunity && job.stage !== 'lost'} onCreate={goCreate} onSaved={refreshHome} />
                  <details id="job-details" className="v2-details lt-details">
                    <summary>Job details and milestones</summary>
                    <div className="overview-split">
                      <ProjectInfoCard job={job} onSave={saveJob} onNavigate={goDest} />
                      <ProjectMilestonesCard job={job} jobId={id} onNavigate={goDest} />
                    </div>
                  </details>
                </>
              )}
            </>
          )}
        {isMobile && !v2 && (
          <>
            <button type="button" className="job-sections-bar" aria-haspopup="dialog" onClick={() => setSectionsOpen(true)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="14" y2="17" />
              </svg>
              <span className="job-sections-bar-text">
                <span className="job-sections-bar-kicker">SECTIONS</span>
                <span className="job-sections-bar-value">{locationLabel}</span>
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            <BottomSheet open={sectionsOpen} onClose={() => setSectionsOpen(false)} title="Sections">
              {jobNav('sheet', () => setSectionsOpen(false))}
            </BottomSheet>
          </>
        )}

        {/* Generating the estimate is the primary action for the whole
            estimating side of Sell, so it is reachable from Scope, Cost
            and Pricing without hunting for it. */}
        {tab === 'Sell' && ['scope', 'cost', 'pricing'].includes(section) && (
          <div className="tab-sections-actions" style={{ marginBottom: 18 }}>
            <Link href={`/jobs/${id}/estimate-builder`} className="btn btn-primary btn-sm">Open Estimate →</Link>
            <Link href={`/jobs/${id}/proposal`} className="btn btn-sm">Generate Estimate Document</Link>
            {(job.proposal_sent_at || hasClientContract(job)) && (
              <Link href={contractPathFor(job)} className="btn btn-sm">{hasClientContract(job) ? 'Their contract →' : 'View / Send Contract →'}</Link>
            )}
          </div>
        )}
        {tab === 'Sell' && ['scope', 'pricing'].includes(section) && <OutsideTracking job={job} onChanged={refreshHome} />}

        {!v2 && tab === 'Overview' && section === 'summary' && (
          <>
            <div className="overview-split">
              <ProjectInfoCard job={job} onSave={saveJob} onNavigate={goDest} />
              <ProjectMilestonesCard job={job} jobId={id} onNavigate={goDest} />
            </div>
            {/* Job Status on the left, Danger Zone on the right (stacked on narrow screens). */}
            <div className="overview-pair">
            {(['new', 'inspected', 'proposal_delivered'].includes(job.stage) || job.stage === 'lost') && (
              <div className="card">
                <h3>Job Status</h3>
                {closingLost ? (
                  <>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 10 }}>Reason for loss</div>
                    <LossReasonPicker value={lossReasonText} onChange={setLossReasonText} />
                    <div className="section-actions">
                      <button className="btn btn-primary btn-sm" onClick={confirmCloseLost}>Save &amp; mark lost</button>
                      <button className="btn btn-sm" onClick={() => setClosingLost(false)}>Cancel</button>
                    </div>
                  </>
                ) : (
                  <>
                    {['new', 'inspected', 'proposal_delivered'].includes(job.stage) && (
                      <button className="btn btn-sm" onClick={() => { setClosingLost(true); setLossReasonText(''); }}>Close Lost</button>
                    )}
                    {job.stage === 'lost' && (
                      <button className="btn btn-sm" onClick={reopenLost}>Reopen</button>
                    )}
                  </>
                )}
              </div>
            )}
            <div className="card">
              <h3>Danger Zone</h3>
              <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 10 }}>
                Permanently deletes this job and everything attached to it. This cannot be undone.
              </div>
              <button className="btn btn-danger" onClick={deleteJob}>Delete job</button>
            </div>
            </div>
          </>
        )}

        {/* ------------------- OVERVIEW: CUSTOMER, FINANCIALS ---------------- */}
        {tab === 'Overview' && section === 'customer' && (
          <>
            {/* Details and Portal & Notifications are two views of the same customer. */}
            <div className="tab-sections" style={{ margin: '0 0 14px' }}>
              <div className="tab-sections-pills">
                <button className={`tab-section-btn ${customerView === 'details' ? 'active' : ''}`} onClick={() => goToCustomerView('details')}>Customer Details</button>
                <button className={`tab-section-btn ${customerView === 'portal' ? 'active' : ''}`} onClick={() => goToCustomerView('portal')}>Portal &amp; Notifications</button>
              </div>
            </div>
            {customerView === 'portal' ? (
              <>
                <PortalAccessCard job={job} jobId={id} onLinkProperty={linkProperty} />
                <NotificationSettingsCard job={job} onSave={saveJob} />
              </>
            ) : (
              <CustomerInfoCard job={job} onSave={saveJob} />
            )}
          </>
        )}

        {tab === 'Overview' && section === 'financials' && (
          <JobCostSummary jobId={id} contractPrice={job.contract_price} projectedCost={job.projected_cost} changeOrders={changeOrders} invoiceAmount={job.invoice_amount} invoiceStatus={job.invoice_status} />
        )}

        {/* ------------------- STAGE OVERVIEW PAGES -------------------------- */}
        {!v2 && ['Sell', 'Plan', 'Build', 'Closeout'].includes(tab) && section === 'overview' && (
          <JobStageOverview
            stage={tab}
            job={job}
            jobId={id}
            currentStageTab={currentStageTab}
            updates={updates}
            changeOrders={changeOrders}
            afterOpportunity={afterOpportunity}
            inFieldPhase={inFieldPhase}
            isDone={isDone}
            onGo={goDest}
            onCreate={goCreate}
          />
        )}

        {/* ------------------------------ SELL ------------------------------ */}
        {tab === 'Sell' && section === 'scope' && (
          <>
            <EstimateActivityCard job={job} jobId={id} onChanged={loadJob} />
            <EstimateSendStatus job={job} />
            <EstimateSetupCard job={job} jobId={id} onSave={saveJob} onApplied={async () => { await loadJob(); setEstimateRev(r => r + 1); }} />
            {job.estimate_mode === 'scopes'
              ? <ScopesNotice jobId={id} />
              : <ScopeCard key={`scope-${estimateRev}`} job={job} jobId={id} onSave={saveJob} />}
            <TermsCard key={`terms-${estimateRev}`} job={job} onSave={saveJob} />
          </>
        )}

        {tab === 'Sell' && section === 'cost' && (job.estimate_mode === 'scopes'
          ? <ScopesNotice jobId={id} />
          : <EstimateTab job={job} jobId={id} section="cost" />
        )}

        {tab === 'Sell' && section === 'pricing' && (job.estimate_mode === 'scopes' ? (
          <>
            <ScopesNotice jobId={id} />
            <PriceCard job={job} jobId={id} onSave={saveJob} />
          </>
        ) : (
          <EstimateTab job={job} jobId={id} section="pricing">
            <PriceCard job={job} jobId={id} onSave={saveJob} />
          </EstimateTab>
        ))}

        {tab === 'Sketch' && (
          <PlansPanel jobId={id} embedded onDone={loadJob} />
        )}

        {/* ------------------------------ PLAN ------------------------------ */}
        {tab === 'Plan' && section === 'budget' && (
          <BudgetCard jobId={id} job={job} />
        )}

        {tab === 'Plan' && (section === 'approved' || section === 'all') && (
          afterOpportunity ? (
            <JobMaterialSelectionsPanel jobId={id} job={job} section={section} />
          ) : (
            <div className="card">
              <h3>Material Selections</h3>
              <div className="empty-state">
                Material selections become available once this job moves past the Opportunity phase (Approved or later). This job is currently {STAGE_LABELS[job.stage]}.
              </div>
            </div>
          )
        )}

        {tab === 'Plan' && section === 'work_orders' && (
          <WorkOrdersCard autoOpen={autoOpen === 'workOrders'} jobId={id} job={job} scopeItems={(job.scope_items || []).map(s => s.text || '').filter(Boolean)} projectAddress={job.project_address} />
        )}

        {/* ------------------------------ BUILD ----------------------------- */}
        {tab === 'Build' && section === 'updates' && (
          afterOpportunity ? (
            <UpdatesCard autoOpen={autoOpen === 'updates'} jobId={id} updates={updates} onChanged={loadUpdates} session={session} />
          ) : (
            <div className="card">
              <h3>Project Updates</h3>
              <div className="empty-state">
                Progress updates become available once this job moves past the Opportunity phase (Approved or later). This job is currently {STAGE_LABELS[job.stage]}.
              </div>
            </div>
          )
        )}

        {tab === 'Build' && section === 'internal' && (
          <InternalUpdatesPanel autoOpen={autoOpen === 'internalUpdates'} jobId={id} session={session} />
        )}

        {tab === 'Build' && section === 'change_orders' && (
          <ChangeOrdersCard autoOpen={autoOpen === 'changeOrders'} jobId={id} changeOrders={changeOrders} onChanged={loadChangeOrders} />
        )}

        {tab === 'Build' && section === 'job_costs' && (
          <ReceiptsCard jobId={id} autoOpen={autoOpen === 'jobCosts'} />
        )}

        {tab === 'Build' && section === 'draws' && (
          <>
            {(job.stage === 'active' || job.stage === 'completed') && job.invoice_status !== 'paid' && (
              <ReadyToInvoiceCard job={job} session={session} onSave={saveJob} />
            )}
            <DrawsCard jobId={id} autoOpen={autoOpen === 'draws'} />
          </>
        )}

        {tab === 'Build' && section === 'pay_apps' && (
          <PayAppsCard jobId={id} job={job} changeOrders={changeOrders} />
        )}

        {tab === 'Build' && section === 'waivers' && (
          <LienWaiversCard autoOpen={autoOpen === 'waivers'} jobId={id} job={job} />
        )}

        {/* ----------------------------- CLOSEOUT --------------------------- */}
        {tab === 'Closeout' && section === 'punch' && (
          inFieldPhase ? (
            <div className="card">
              <h3>Punch List</h3>
              <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 12 }}>
                Final fixes before you close the job. Assign an item to a sub and they update it from their portal; tick &ldquo;show to customer&rdquo; if they should follow along. Open items hold back the review request.
              </div>
              <PunchItemsPanel jobId={id} kind="punch" autoOpen={autoOpen === 'punchList'} />
            </div>
          ) : (
            <div className="card">
              <h3>Punch List</h3>
              <div className="empty-state">
                The punch list opens once work is underway (Active or later). This job is currently {STAGE_LABELS[job.stage]}.
              </div>
            </div>
          )
        )}

        {tab === 'Closeout' && section === 'warranty' && (
          inFieldPhase ? (
            <WarrantyCard jobId={id} job={job} />
          ) : (
            <div className="card">
              <h3>Warranty</h3>
              <div className="empty-state">
                The warranty period starts when the job is marked Completed. This job is currently {STAGE_LABELS[job.stage]}.
              </div>
            </div>
          )
        )}

        {tab === 'Closeout' && section === 'invoice' && (
          <>
            {(job.stage === 'active' || job.stage === 'completed') && job.invoice_status !== 'paid' && (
              <ReadyToInvoiceCard job={job} session={session} onSave={saveJob} />
            )}
            {(job.stage === 'completed' || job.stage === 'invoiced' || job.stage === 'paid') ? (
              <InvoiceCard job={job} onSave={saveJob} jobId={id} />
            ) : (
              <div className="card">
                <h3>Final Invoice</h3>
                <div className="empty-state">
                  The final invoice becomes available once this job is Completed. This job is currently {STAGE_LABELS[job.stage]}.
                </div>
                <div className="section-actions">
                  <button className="btn btn-sm" onClick={() => goDest('draws')}>View progress draws →</button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'Closeout' && section === 'review' && (
          isDone ? (
            <ReviewRequestCard job={job} onSave={saveJob} />
          ) : (
            <div className="card">
              <h3>Review Request</h3>
              <div className="empty-state">
                The review request is available once the job is Completed. This job is currently {STAGE_LABELS[job.stage]}.
              </div>
            </div>
          )
        )}

        {/* ----------------------- AVAILABLE AT EVERY STAGE ----------------- */}
        {tab === 'Schedule' && (
          <>
            <ScheduleCard job={job} jobId={id} onAdd={() => setScheduleItemOpen(true)} refreshKey={scheduleRev} onJobChanged={refreshHome} />
            <ScheduleRiskBadge jobId={id} />
            <ScheduleDelayCard jobId={id} job={job} />
            <BlackoutDatesCard jobId={id} />
          </>
        )}

        {tab === 'Photos' && (
          <PhotoGallery jobId={id} title="Job Photos" />
        )}

        {tab === 'Documents' && (
          <IssuedDocumentsCard jobId={id} job={job} updates={updates} changeOrders={changeOrders} />
        )}

        {tab === 'Messages' && section === 'messages' && (
          <JobMessagesCard jobId={id} job={job} />
        )}

        {tab === 'Messages' && section === 'email' && (
          <EmailThreadCard jobId={id} job={job} />
        )}
          </div>
            {home && (
              <aside className="v2-job-context">
                <JobContext job={job} opens={timeline.counts.opens} photos={timeline.counts.photos} approved={!!row?.facts.approved} inviting={inviting} onInvite={inviteWithCheck}
                  onClient={() => goDest('customer')} onPortal={() => goDest('portal')} onPhotos={() => goDest('photos')} onFiles={() => goDest('documents')} />
              </aside>
            )}
        </div>
      </div>
    </AppShell>
  );
}
