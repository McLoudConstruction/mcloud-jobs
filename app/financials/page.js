'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import { flattenJobFinancials } from '../../lib/jobFinancials';
import AppShell from '../../components/AppShell';
import DataTable from '../../components/DataTable';
import { jobHref } from '../../lib/links';
import { attachCosts } from '../../lib/costFields';
import MoneyLight from '../../components/v2/MoneyLight';
import SectionHead from '../../components/v2/SectionHead';
import { useLayout } from '../../lib/useLayout';
import { moneyOverview } from '../../lib/moneyOverview';
import { companyPlace } from '../../lib/names';
import LoadingScreen from '../../components/LoadingScreen';

function fmtMoney(v) {
  if (v === null || v === undefined) return '—';
  return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

export default function FinancialDashboardPage() {
  const { session, loading } = useRequireAuth();
  const [jobs, setJobs] = useState([]);
  const [jobCosts, setJobCosts] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [businessExpenses, setBusinessExpenses] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [draws, setDraws] = useState([]);
  const [drillDown, setDrillDown] = useState(null); // 'revenue' | 'costs' | 'ap' | 'ar' | null
  // Collapsed by default — the Jobs table is the heaviest thing on this
  // page (9 columns on desktop, and on mobile it's a whole separate card
  // list), so it stays out of the way until someone actually wants it
  // rather than adding a permanent scroll-past on every visit.
  const [jobsOpen, setJobsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [ready, setReady] = useState(false);
  const { on: newLayout } = useLayout();

  useEffect(() => {
    function checkSize() { setIsMobile(window.innerWidth < 900); }
    checkSize();
    window.addEventListener('resize', checkSize);
    return () => window.removeEventListener('resize', checkSize);
  }, []);

  const loadAll = useCallback(async () => {
    const [{ data: j }, { data: jc }, { data: wo }, { data: be }, { data: r }, { data: inv }] = await Promise.all([
      supabase.from('jobs').select('*, job_financials(contract_price, invoice_amount, invoice_status)'),
      supabase.from('job_costs').select('*'),
      supabase.from('work_orders').select('*, jobs(project_number, customer_name), companies(company_name)'),
      supabase.from('business_expenses').select('*'),
      supabase.from('receipts').select('*, jobs(project_number)'),
      supabase.from('invoices').select('*, jobs(project_number, customer_name, project_type, project_address, property_name)'),
    ]);
    if (j) setJobs(flattenJobFinancials(await attachCosts('job', j)));
    if (jc) setJobCosts(jc);
    if (wo) setWorkOrders(wo);
    if (be) setBusinessExpenses(be);
    if (r) setReceipts(r);
    if (inv) setDraws(inv);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!session) return;
    loadAll();
    const channel = supabase
      .channel('financial-dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_costs' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'business_expenses' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'receipts' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, loadAll)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, loadAll]);

  if (loading || !session) return <LoadingScreen />;

  const now = new Date();
  const money = moneyOverview({ jobs, jobCosts, workOrders, businessExpenses, receipts, draws }, now);
  const { incomeYtd, incomeMtd, revenueYtd, revenueMtd, openAP, openAR, grossProfit, rows: jobRows } = money;
  const totalActualCosts = money.actualCosts;
  const totalCommittedCosts = money.committedCosts;
  const jobsWithDraws = new Set(draws.map(d => d.job_id));

  // The Snapshot row — Revenue / Income / Costs / AP / AR — as one set of
  // tiles shared between the mobile scroll strip and the desktop grid,
  // instead of writing the five buttons out twice.
  const kpis = [
    { key: 'revenue', label: 'Revenue YTD', value: fmtMoney(revenueYtd), sub: `${fmtMoney(revenueMtd)} this month` },
    { key: 'income', label: 'Income YTD', value: fmtMoney(incomeYtd), sub: `${fmtMoney(incomeMtd)} this month` },
    { key: 'costs', label: 'Total Job Costs', value: fmtMoney(totalActualCosts + totalCommittedCosts), sub: `${fmtMoney(totalCommittedCosts)} committed` },
    { key: 'ap', label: 'Open AP', value: fmtMoney(openAP), sub: 'Owed to subs & vendors' },
    { key: 'ar', label: 'Open AR', value: fmtMoney(openAR), sub: 'Owed by customers' },
  ];

  async function exportJobs() {
    const { exportToSheet } = await import('../../lib/exportToSheet');
    const fixed = v => (v === null ? '' : Number(v.toFixed(1)));
    exportToSheet({
      fileName: 'job-financials', sheetName: 'Job Financials', rows: jobRows,
      columns: [
        ['Project #', j => j.project_number], ['Customer', j => j.customer_name || 'Unnamed'], ['Contract Price', j => j.price],
        ['Billed', j => j.billed], ['Collected', j => j.collected], ['Projected Cost', j => j.projected_cost],
        ['Projected Margin', j => j.projectedMargin], ['Projected Margin %', j => fixed(j.projectedMarginPercent)],
        ['Committed Cost', j => j.committed], ['Actual Cost', j => j.actual], ['Actual Margin', j => j.margin], ['Margin %', j => fixed(j.marginPercent)],
      ].map(([label, value]) => ({ label, value })),
    });
  }

  const details = (
    <>
        {drillDown === 'income' && (
          <div className="card" role="region">
            <h3>Cash Collected This Year</h3>
            {jobs.filter(j => !jobsWithDraws.has(j.id) && j.invoice_status === 'paid' && j.invoiced_at && new Date(j.invoiced_at).getFullYear() === now.getFullYear()).map(j => (
              <DrillRow key={j.id} href={jobHref(j.id, 'finalInvoice')} label={[`#${j.project_number}`, j.customer_name || 'Unnamed', companyPlace(j)].filter(Boolean).join(' · ')} value={fmtMoney(j.invoice_amount)} />
            ))}
            {draws.filter(d => d.status === 'paid' && d.paid_at && new Date(d.paid_at).getFullYear() === now.getFullYear()).map(d => (
              <DrillRow key={d.id} href={d.job_id ? jobHref(d.job_id, 'draws') : undefined} label={`${d.jobs ? `#${d.jobs.project_number}` : ''} · ${d.description || 'Draw'}`} value={fmtMoney(d.amount)} />
            ))}
          </div>
        )}

        {drillDown === 'revenue' && (
          <div className="card" role="region">
            <h3>Jobs Approved This Year</h3>
            {jobs.filter(j => j.approved_at && new Date(j.approved_at).getFullYear() === now.getFullYear()).map(j => (
              <DrillRow key={j.id} href={jobHref(j.id, 'jobFinancials')} label={[`#${j.project_number}`, j.customer_name || 'Unnamed', companyPlace(j)].filter(Boolean).join(' · ')} value={fmtMoney(j.contract_price)} />
            ))}
          </div>
        )}

        {drillDown === 'costs' && (
          <div className="card" role="region">
            <h3>All Job Costs</h3>
            {jobCosts.slice().sort((a, b) => new Date(b.cost_date) - new Date(a.cost_date)).map(c => {
              const job = jobs.find(j => j.id === c.job_id);
              return (
                <DrillRow
                  key={c.id}
                  href={job ? jobHref(job.id, 'changeOrders') : undefined}
                  label={`${job ? `#${job.project_number}` : 'Unknown job'} · ${c.description || c.category} (${c.status})`}
                  value={fmtMoney(c.amount)}
                />
              );
            })}
          </div>
        )}

        {drillDown === 'ap' && (
          <div className="card" role="region">
            <h3>Open Payables</h3>
            {workOrders.filter(wo => wo.status !== 'paid').map(wo => (
              <DrillRow
                key={wo.id}
                href={wo.job_id ? jobHref(wo.job_id, 'workOrders') : undefined}
                label={`${wo.companies?.company_name || 'Unknown company'} · ${wo.jobs ? `#${wo.jobs.project_number}` : ''} (${wo.status})`}
                value={fmtMoney(wo.invoiced_amount ?? wo.amount)}
              />
            ))}
            {businessExpenses.filter(be => be.payment_status === 'unpaid').map(be => (
              <DrillRow key={be.id} label={`${be.vendor_name || 'Business expense'} (overhead)`} value={fmtMoney(be.amount)} />
            ))}
            {receipts.filter(r => r.payment_status === 'unpaid').map(r => (
              <DrillRow
                key={r.id}
                href={r.job_id ? jobHref(r.job_id, 'jobCosts') : undefined}
                label={`${r.vendor_name || 'Receipt'} · ${r.jobs ? `#${r.jobs.project_number}` : 'unlinked'} (unpaid)`}
                value={fmtMoney(r.amount)}
              />
            ))}
          </div>
        )}

        {drillDown === 'ar' && (
          <div className="card" role="region">
            <h3>Open Receivables</h3>
            {jobs.filter(j => !jobsWithDraws.has(j.id) && j.invoice_status === 'sent').map(j => (
              <DrillRow key={j.id} href={jobHref(j.id, 'finalInvoice')} label={[`#${j.project_number}`, j.customer_name || 'Unnamed', companyPlace(j)].filter(Boolean).join(' · ')} value={fmtMoney(j.invoice_amount)} />
            ))}
            {draws.filter(d => d.status === 'sent').map(d => (
              <DrillRow key={d.id} href={d.job_id ? jobHref(d.job_id, 'draws') : undefined} label={`${d.jobs ? `#${d.jobs.project_number}` : ''} · ${d.description || 'Draw'} (${[d.jobs?.customer_name, companyPlace(d.jobs)].filter(Boolean).join(' · ')})`} value={fmtMoney(d.amount)} />
            ))}
          </div>
        )}
    </>
  );

  if (newLayout) {
    return (
      <AppShell>
        <MoneyLight ready={ready} money={money} drillDown={drillDown} setDrillDown={setDrillDown} details={details} onExport={exportJobs} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="container">
        <h2 style={{ margin: '0 0 20px', color: 'var(--heading)' }}>Financials</h2>

        {isMobile ? (
          <div
            className="hide-scrollbar"
            style={{
              display: 'flex', gap: 10, width: '100%', minWidth: 0, maxWidth: '100%',
              overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollSnapType: 'x proximity',
            }}
          >
            {kpis.map(k => (
              <button
                key={k.key}
                className={`kpi-card ${drillDown === k.key ? 'kpi-card-active' : ''}`}
                style={{ flexShrink: 0, width: 152, scrollSnapAlign: 'start' }}
                onClick={() => setDrillDown(drillDown === k.key ? null : k.key)}
              >
                <div className="portal-info-label">{k.label}</div>
                <div className="portal-info-value" style={{ fontSize: 16 }}>{k.value}</div>
                <div style={{ fontSize: 10.5, color: 'var(--ink-soft)', marginTop: 3 }}>{k.sub}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="portal-info-grid" style={{ marginBottom: 4 }}>
            {kpis.map(k => (
              <button
                key={k.key}
                className={`kpi-card ${drillDown === k.key ? 'kpi-card-active' : ''}`}
                onClick={() => setDrillDown(drillDown === k.key ? null : k.key)}
              >
                <div className="portal-info-label">{k.label}</div>
                <div className="portal-info-value">{k.value}</div>
                <div style={{ fontSize: 11, color: 'var(--ink-soft)' }}>{k.sub}</div>
              </button>
            ))}
          </div>
        )}
        <div style={{ fontSize: 11, color: 'var(--ink-soft)', marginTop: 8 }}>
          Revenue = contract price the month a job is Approved (sold). Income = cash actually collected.
        </div>

        <div className="card" style={{ marginTop: 16 }}>
          <div className="portal-info-label">Gross Profit YTD (Income − Actual Costs)</div>
          <div className="portal-info-value" style={{ fontSize: 22, color: grossProfit < 0 ? '#a13f3f' : undefined }}>{fmtMoney(grossProfit)}</div>
        </div>

        {details}

        <div className="card">
          <button type="button" className="fin-accordion-header" onClick={() => setJobsOpen(o => !o)}>
            <h3 style={{ margin: 0 }}>Jobs — Cost &amp; Margin</h3>
            <span className="fin-accordion-meta">
              {jobRows.length} job{jobRows.length === 1 ? '' : 's'}
              <span className={`fin-accordion-chevron ${jobsOpen ? 'open' : ''}`}>›</span>
            </span>
          </button>
          {jobsOpen && jobRows.length === 0 && <div className="empty-state">No job financial activity yet.</div>}
          {jobsOpen && jobRows.length > 0 && isMobile && (
            <div className="fin-job-list">
              {jobRows.map(j => (
                <Link key={j.id} href={jobHref(j.id, 'jobFinancials')} className="fin-job-row">
                  <div className="fin-job-row-top">
                    <span className="fin-job-row-name">#{j.project_number} — {j.customer_name || 'Unnamed'}</span>
                    <span className="fin-job-row-margin" style={{ color: j.marginPercent != null && j.marginPercent < 0 ? '#a13f3f' : undefined }}>
                      {j.marginPercent != null ? `${j.marginPercent.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                  {companyPlace(j) && <div className="fin-job-row-sub">{companyPlace(j)}</div>}
                  <div className="fin-job-row-sub">Contract {fmtMoney(j.contract_price)} · Cost {fmtMoney(j.total)} · Margin {fmtMoney(j.margin)}</div>
                </Link>
              ))}
            </div>
          )}
          {jobsOpen && jobRows.length > 0 && !isMobile && (
            <DataTable
              getRowKey={j => j.id}
              onRowClick={j => window.location.href = jobHref(j.id, 'jobFinancials')}
              rows={jobRows}
              exportFileName="job-financials"
              exportSheetName="Job Financials"
              columns={[
                { key: 'project_number', label: 'Project #', defaultWidth: 100, exportValue: j => j.project_number, render: j => `#${j.project_number}` },
                { key: 'customer_name', label: 'Customer', defaultWidth: 170, render: j => <>{j.customer_name || 'Unnamed'}{companyPlace(j) && <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{companyPlace(j)}</div>}</> },
                { key: 'contract_price', label: 'Contract Price', defaultWidth: 130, filterable: false, exportValue: j => j.contract_price, render: j => fmtMoney(j.contract_price) },
                { key: 'projected_cost', label: 'Projected Cost', defaultWidth: 130, filterable: false, exportValue: j => j.projected_cost, render: j => fmtMoney(j.projected_cost) },
                { key: 'projectedMargin', label: 'Projected Margin', defaultWidth: 140, filterable: false, exportValue: j => j.projectedMargin, render: j => <span style={{ color: j.projectedMargin != null && j.projectedMargin < 0 ? '#a13f3f' : undefined }}>{fmtMoney(j.projectedMargin)}</span> },
                { key: 'projectedMarginPercent', label: 'Projected Margin %', defaultWidth: 140, filterable: false, exportValue: j => (j.projectedMarginPercent != null ? Number(j.projectedMarginPercent.toFixed(1)) : ''), render: j => <span style={{ color: j.projectedMarginPercent != null && j.projectedMarginPercent < 0 ? '#a13f3f' : undefined }}>{j.projectedMarginPercent != null ? `${j.projectedMarginPercent.toFixed(1)}%` : '—'}</span> },
                { key: 'committed', label: 'Committed Cost', defaultWidth: 130, filterable: false, exportValue: j => j.committed, render: j => fmtMoney(j.committed) },
                { key: 'actual', label: 'Actual Cost', defaultWidth: 120, filterable: false, exportValue: j => j.actual, render: j => fmtMoney(j.actual) },
                { key: 'margin', label: 'Actual Margin', defaultWidth: 130, filterable: false, exportValue: j => j.margin, render: j => <span style={{ color: j.margin != null && j.margin < 0 ? '#a13f3f' : undefined }}>{fmtMoney(j.margin)}</span> },
                { key: 'marginPercent', label: 'Margin %', defaultWidth: 100, filterable: false, exportValue: j => (j.marginPercent != null ? Number(j.marginPercent.toFixed(1)) : ''), render: j => <span style={{ color: j.marginPercent != null && j.marginPercent < 0 ? '#a13f3f' : undefined }}>{j.marginPercent != null ? `${j.marginPercent.toFixed(1)}%` : '—'}</span> },
              ]}
            />
          )}
        </div>
      </div>
    </AppShell>
  );
}

function DrillRow({ href, label, value }) {
  const content = (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
      <span style={{ minWidth: 0, overflowWrap: 'break-word' }}>{label}</span>
      <b style={{ flexShrink: 0 }}>{value}</b>
    </div>
  );
  return href ? <Link href={href} style={{ color: 'inherit', textDecoration: 'none' }}>{content}</Link> : content;
}
