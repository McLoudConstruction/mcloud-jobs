'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import { flattenJobFinancials } from '../../lib/jobFinancials';
import AppShell from '../../components/AppShell';
import { jobHref } from '../../lib/links';
import { attachCosts } from '../../lib/costFields';
import MoneyLight from '../../components/v2/MoneyLight';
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
  const [ready, setReady] = useState(false);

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
  const { rows: jobRows } = money;
  const jobsWithDraws = new Set(draws.map(d => d.job_id));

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

  return (
    <AppShell>
      <MoneyLight ready={ready} money={money} drillDown={drillDown} setDrillDown={setDrillDown} details={details} onExport={exportJobs} />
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
