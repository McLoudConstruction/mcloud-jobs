'use client';
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../../components/AppShell';
import DataTable from '../../components/DataTable';
import { flattenJobFinancials } from '../../lib/jobFinancials';
import { jobHref, billingDestination } from '../../lib/links';
import LoadingScreen from '../../components/LoadingScreen';

function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return '—';
  return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}
function fmtDate(v) {
  if (!v) return '—';
  return new Date(v.length === 10 ? v + 'T00:00:00' : v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function InvoicesDashboardPage() {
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
    const [{ data: j }, { data: d }] = await Promise.all([
      supabase.from('jobs').select('*, job_financials(contract_price, invoice_amount, invoice_status)').in('stage', ['active', 'completed', 'invoiced']),
      supabase.from('invoices').select('*'),
    ]);
    if (j) setJobs(flattenJobFinancials(j));
    if (d) setDraws(d);
  }, []);

  useEffect(() => {
    if (!session) return;
    loadAll();
    const channel = supabase.channel('invoices-dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, loadAll)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, loadAll]);

  if (loading || !session) return <LoadingScreen />;

  const rows = jobs.map(j => {
    const jobDraws = draws.filter(d => d.job_id === j.id);
    const usesDraws = jobDraws.length > 0;

    let status, urgency, outstanding;
    if (usesDraws) {
      const unsent = jobDraws.filter(d => d.status === 'not_sent').length;
      const sent = jobDraws.filter(d => d.status === 'sent').length;
      const paid = jobDraws.filter(d => d.status === 'paid').length;
      outstanding = jobDraws.filter(d => d.status !== 'paid').reduce((s, d) => s + Number(d.amount || 0), 0);
      if (unsent > 0) { status = `${unsent} draw${unsent === 1 ? '' : 's'} not yet sent`; urgency = 2; }
      else if (sent > 0) { status = `${sent} draw${sent === 1 ? '' : 's'} awaiting payment`; urgency = 1; }
      else if (paid === jobDraws.length) { status = 'Fully paid'; urgency = 0; }
      else { status = 'Draws in progress'; urgency = 1; }
    } else {
      outstanding = j.invoice_status === 'paid' ? 0 : Number(j.invoice_amount || 0);
      if (!j.invoice_amount) { status = 'No invoice issued yet'; urgency = j.stage === 'completed' ? 3 : 2; }
      else if (j.invoice_status === 'not_sent') { status = 'Invoice drafted, not sent'; urgency = 3; }
      else if (j.invoice_status === 'sent') { status = 'Invoice sent, awaiting payment'; urgency = 1; }
      else { status = 'Paid'; urgency = 0; }
    }

    // A job using draws can still be meaningfully flagged "ready to
    // invoice" — it means the next draw needs to go out, not that the
    // whole job needs a first invoice. Previously this only ever showed
    // for single-invoice jobs, so flagging a draws-based job silently
    // did nothing on this dashboard.
    const flaggedReady = j.ready_to_invoice && (usesDraws ? true : !j.invoice_amount);
    if (flaggedReady) urgency = Math.max(urgency, 3);

    return { ...j, usesDraws, status, urgency, outstanding, flaggedReady };
  })
    .sort((a, b) => {
      if (b.urgency !== a.urgency) return b.urgency - a.urgency;
      return new Date(a.expected_close_date || '9999-12-31') - new Date(b.expected_close_date || '9999-12-31');
    });

  return (
    <AppShell>
      <div className="container container-wide">
        <h2 style={{ margin: '0 0 6px', color: 'var(--heading)' }}>Invoices</h2>
        <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 16 }}>
          Jobs nearing completion or with invoicing action still needed. Click a row to issue or manage its invoice.
        </div>

        {rows.length === 0 && <div className="empty-state">No jobs with billing set up yet.</div>}

        {rows.length > 0 && isMobile && (
          <div className="entity-mobile-list">
            {rows.map(r => (
              <button
                key={r.id}
                className={`entity-mobile-row ${r.urgency === 0 ? 'row-settled' : ''}`}
                onClick={() => window.location.href = jobHref(r.id, billingDestination(r.stage))}
              >
                <span className="entity-mobile-row-text">
                  <span className="entity-mobile-row-title">{r.customer_name || 'Unnamed'}</span>
                  <span className="entity-mobile-row-sub">{r.status}</span>
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--heading)' }}>{fmtMoney(r.outstanding)}</span>
                  {r.flaggedReady && <span className="entity-mobile-row-tag">Ready to Invoice</span>}
                </span>
                <span className="jobs-row-chevron" aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        )}

        {rows.length > 0 && !isMobile && (
          <DataTable
            getRowKey={r => r.id}
            onRowClick={r => window.location.href = jobHref(r.id, billingDestination(r.stage))}
            rows={rows}
            exportFileName="invoices"
            exportSheetName="Invoices"
            rowClassName={r => r.urgency === 0 ? 'row-settled' : ''}
            columns={[
              { key: 'project_number', label: 'Project #', defaultWidth: 100, exportValue: r => r.project_number, render: r => `#${r.project_number}` },
              { key: 'customer_name', label: 'Customer', defaultWidth: 190, exportValue: r => r.customer_name, render: r => r.customer_name || 'Unnamed' },
              { key: 'stage', label: 'Stage', defaultWidth: 110, exportValue: r => r.stage, render: r => r.stage },
              { key: 'expected_close_date', label: 'Expected Close', defaultWidth: 130, filterable: false, exportValue: r => r.expected_close_date, render: r => fmtDate(r.expected_close_date) },
              { key: 'billing_type', label: 'Billing Type', defaultWidth: 120, filterable: false, exportValue: r => (r.usesDraws ? 'Draws' : 'Single Invoice'), render: r => r.usesDraws ? 'Draws' : 'Single Invoice' },
              { key: 'flaggedReady', label: 'Ready to Invoice', defaultWidth: 130, filterable: false, exportValue: r => !!r.flaggedReady, render: r => r.flaggedReady ? <span style={{ color: '#3a6b45', fontWeight: 700 }}>Yes</span> : '—' },
              { key: 'status', label: 'Status', defaultWidth: 220, exportValue: r => r.status, render: r => r.status },
              { key: 'outstanding', label: 'Outstanding', defaultWidth: 120, filterable: false, exportValue: r => r.outstanding, render: r => fmtMoney(r.outstanding) },
            ]}
          />
        )}
      </div>
    </AppShell>
  );
}
