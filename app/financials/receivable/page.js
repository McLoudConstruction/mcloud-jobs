'use client';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { useRequireAuth } from '../../../lib/useAuth';
import AppShell from '../../../components/AppShell';
import { flattenJobFinancials } from '../../../lib/jobFinancials';
import { jobHref } from '../../../lib/links';
import { agingLabel } from '../../../lib/format';
import { companyPlace } from '../../../lib/names';
import LoadingScreen from '../../../components/LoadingScreen';

function fmtMoney(v) {
  if (v === null || v === undefined) return '—';
  return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function daysAgo(dateStr) {
  if (!dateStr) return null;
  const diff = Date.now() - new Date(dateStr).getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

export default function ReceivablePage() {
  const { session, loading } = useRequireAuth();
  const [jobs, setJobs] = useState([]);
  const [draws, setDraws] = useState([]);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    function checkSize() { setIsMobile(window.innerWidth < 900); }
    checkSize();
    window.addEventListener('resize', checkSize);
    return () => window.removeEventListener('resize', checkSize);
  }, []);

  const loadAll = useCallback(async () => {
    const [{ data: j }, { data: inv }] = await Promise.all([
      supabase.from('jobs').select('*, job_financials!inner(contract_price, invoice_amount, invoice_status)').eq('job_financials.invoice_status', 'sent'),
      supabase.from('invoices').select('*, jobs(project_number, customer_name, project_type, project_address, property_name)').eq('status', 'sent'),
    ]);
    if (j) setJobs(flattenJobFinancials(j));
    if (inv) setDraws(inv);
  }, []);

  useEffect(() => {
    if (!session) return;
    loadAll();
    const channel = supabase
      .channel('ar-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_financials' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, loadAll)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, loadAll]);

  if (loading || !session) return <LoadingScreen />;

  // A job with any draws is billed via progress invoicing — its old single
  // invoice_status field is no longer the source of truth, so exclude it
  // from the single-invoice list to avoid double-counting.
  const jobsWithDraws = new Set(draws.map(d => d.job_id));
  const singleInvoiceJobs = jobs.filter(j => !jobsWithDraws.has(j.id));

  const total = singleInvoiceJobs.reduce((s, j) => s + Number(j.invoice_amount || 0), 0) + draws.reduce((s, d) => s + Number(d.amount || 0), 0);
  const sortedJobs = singleInvoiceJobs.slice().sort((a, b) => new Date(a.invoiced_at || 0) - new Date(b.invoiced_at || 0));
  const sortedDraws = draws.slice().sort((a, b) => new Date(a.invoiced_at || 0) - new Date(b.invoiced_at || 0));

  return (
    <AppShell>
      <div className="container">
        <h2 style={{ margin: '0 0 20px', color: 'var(--heading)' }}>Accounts Receivable</h2>

        <div className="card">
          <div className="portal-info-label">Total Open Receivables</div>
          <div className="portal-info-value" style={{ fontSize: 22 }}>{fmtMoney(total)}</div>
        </div>

        <div className="card">
          <h3>Unpaid Draws (Progress Invoicing)</h3>
          {sortedDraws.length === 0 && <div className="empty-state">Nothing outstanding.</div>}
          {sortedDraws.length > 0 && isMobile && (
            <div className="data-mobile-list">
              {sortedDraws.map(d => (
                <div key={d.id} className="data-mobile-row" onClick={() => window.location.href = jobHref(d.job_id, 'draws')} style={{ cursor: 'pointer' }}>
                  <span className="data-mobile-row-text">
                    <span className="data-mobile-row-title">{d.jobs?.customer_name || 'Unnamed'}</span>
                    <span className="data-mobile-row-sub">{d.jobs ? `#${d.jobs.project_number}` : '—'}{companyPlace(d.jobs) ? ` · ${companyPlace(d.jobs)}` : ''} · {d.description || 'Draw'} · {agingLabel(daysAgo(d.invoiced_at))}</span>
                  </span>
                  <span className="data-mobile-row-amount">{fmtMoney(d.amount)}</span>
                </div>
              ))}
            </div>
          )}
          {sortedDraws.length > 0 && !isMobile && (
            <div className="data-table-wrap">
              <table className="data-table" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th style={{ width: 110 }}>Project #</th>
                    <th style={{ width: 160 }}>Customer</th>
                    <th style={{ width: 160 }}>Draw</th>
                    <th style={{ width: 120 }}>Amount</th>
                    <th style={{ width: 100 }}>Age</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedDraws.map(d => (
                    <tr key={d.id} onClick={() => window.location.href = jobHref(d.job_id, 'draws')}>
                      <td>{d.jobs ? `#${d.jobs.project_number}` : '—'}</td>
                      <td>{d.jobs?.customer_name || 'Unnamed'}{companyPlace(d.jobs) && <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{companyPlace(d.jobs)}</div>}</td>
                      <td>{d.description || 'Draw'}</td>
                      <td>{fmtMoney(d.amount)}</td>
                      <td>{agingLabel(daysAgo(d.invoiced_at))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h3>Unpaid Single Invoices</h3>
          {sortedJobs.length === 0 && <div className="empty-state">Nothing outstanding.</div>}
          {sortedJobs.length > 0 && isMobile && (
            <div className="data-mobile-list">
              {sortedJobs.map(j => (
                <div key={j.id} className="data-mobile-row" onClick={() => window.location.href = jobHref(j.id, 'finalInvoice')} style={{ cursor: 'pointer' }}>
                  <span className="data-mobile-row-text">
                    <span className="data-mobile-row-title">{j.customer_name || 'Unnamed'}</span>
                    <span className="data-mobile-row-sub">#{j.project_number}{companyPlace(j) ? ` · ${companyPlace(j)}` : ''} · {agingLabel(daysAgo(j.invoiced_at))}</span>
                  </span>
                  <span className="data-mobile-row-amount">{fmtMoney(j.invoice_amount)}</span>
                </div>
              ))}
            </div>
          )}
          {sortedJobs.length > 0 && !isMobile && (
            <div className="data-table-wrap">
              <table className="data-table" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th style={{ width: 110 }}>Project #</th>
                    <th style={{ width: 200 }}>Customer</th>
                    <th style={{ width: 130 }}>Amount</th>
                    <th style={{ width: 110 }}>Age</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedJobs.map(j => (
                    <tr key={j.id} onClick={() => window.location.href = jobHref(j.id, 'finalInvoice')}>
                      <td>#{j.project_number}</td>
                      <td>{j.customer_name || 'Unnamed'}{companyPlace(j) && <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{companyPlace(j)}</div>}</td>
                      <td>{fmtMoney(j.invoice_amount)}</td>
                      <td>{agingLabel(daysAgo(j.invoiced_at))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
