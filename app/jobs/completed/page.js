'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabaseClient';
import { useRequireAuth } from '../../../lib/useAuth';
import AppShell from '../../../components/AppShell';
import { formattedProjectNumber } from '../../../lib/constants';
import { completedRows, warrantyChange, FINISHING_STAGES } from '../../../lib/completed';
import { isoDay, longDate } from '../../../lib/estimateModel';
import { appHref, jobHref } from '../../../lib/links';
import { allRows } from '../../../lib/estimateBuilderData';
import { companyPlace } from '../../../lib/names';
import LoadingScreen from '../../../components/LoadingScreen';

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data || []; };

export default function CompletedPage() {
  const { session, loading } = useRequireAuth();
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const today = isoDay(new Date().toISOString(), 'America/Chicago');

  const load = useCallback(async () => {
    try {
      const [jobs, punchItems, warranties, invoices] = await Promise.all([
        allRows(() => supabase.from('jobs').select('*').in('stage', FINISHING_STAGES).order('id')),
        allRows(() => supabase.from('punch_items').select('job_id, kind, status').eq('kind', 'punch').order('id')),
        supabase.from('warranties').select('*').then(must),
        allRows(() => supabase.from('invoices').select('id, job_id, status, description').order('id')),
      ]);
      setData({ jobs, punchItems, warranties, invoices });
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { if (session) load(); }, [session, load]);

  const { done, waiting } = useMemo(() => completedRows(data || {}), [data]);
  const matches = row => {
    const q = search.trim().toLowerCase();
    return !q || [row.job.project_number, row.job.customer_name, row.job.project_address].some(v => String(v || '').toLowerCase().includes(q));
  };

  async function saveWarranty(row, value) {
    if (value === row.warrantyEnd && row.warrantySaved) return;
    const change = warrantyChange(row, value, today);
    if (change.error) { setError(change.error); return; }
    const { error: saveError } = change.update
      ? await supabase.from('warranties').update(change.update).eq('id', row.warranty.id)
      : await supabase.from('warranties').insert(change.insert);
    if (saveError) { setError(saveError.message); return; }
    load();
  }

  if (loading || !session) return <LoadingScreen />;

  return (
    <AppShell>
      <div className="container">
        <div className="top-actions">
          <div>
            <h2 style={{ margin: '0 0 4px', color: 'var(--heading)' }}>Completed</h2>
            <div style={{ fontSize: 12.5, color: 'var(--ink-soft)' }}>Punch list done and final invoice paid. Warranty runs one year from finish unless you change the date.</div>
          </div>
          <Link href={appHref('jobs')} className="btn btn-sm">← Back to Jobs</Link>
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
        {!data && !error && <div className="empty-state">Loading…</div>}
        {data && (
          <>
            <div className="search-bar">
              <input aria-label="Search completed jobs" placeholder="Search by project #, customer or address" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {done.filter(matches).length === 0 ? <div className="empty-state">No completed jobs yet.</div> : (
              <div className="completed-scroll">
                <table className="data-table">
                  <thead><tr><th>Project</th><th>Customer</th><th>Address</th><th>Finished</th><th>Warranty ends</th></tr></thead>
                  <tbody>
                    {done.filter(matches).map(row => (
                      <tr key={row.job.id}>
                        <td data-label="Project"><Link href={jobHref(row.job.id)} style={{ textDecoration: 'underline' }}>{formattedProjectNumber(row.job)}</Link></td>
                        <td data-label="Customer">{row.job.customer_name || 'Unnamed customer'}</td>
                        <td data-label="Address">{row.job.project_address || companyPlace(row.job)}</td>
                        <td data-label="Finished">{row.finishedOn ? longDate(row.finishedOn) : 'Not recorded'}</td>
                        <td data-label="Warranty ends">
                          {row.warranty?.status === 'void' ? 'Void' : (
                            <input key={row.warrantyEnd || 'none'} type="date" aria-label={`Warranty end date for ${row.job.customer_name || row.job.project_number}`}
                              defaultValue={row.warrantyEnd || ''} onBlur={e => e.target.value && saveWarranty(row, e.target.value)} />
                          )}
                          {row.warrantyEnd && row.warrantyEnd < today && <span className="eb-sub"> Ended</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {waiting.filter(matches).length > 0 && (
              <>
                <h3 style={{ marginTop: 24 }}>Still in closeout ({waiting.filter(matches).length})</h3>
                <div className="completed-scroll">
                  <table className="data-table">
                    <thead><tr><th>Project</th><th>Customer</th><th>Waiting on</th></tr></thead>
                    <tbody>
                      {waiting.filter(matches).map(row => (
                        <tr key={row.job.id}>
                          <td data-label="Project"><Link href={jobHref(row.job.id, 'closeoutOverview')} style={{ textDecoration: 'underline' }}>{formattedProjectNumber(row.job)}</Link></td>
                          <td data-label="Customer">{row.job.customer_name || 'Unnamed customer'}{companyPlace(row.job) && <div className="eb-sub">{companyPlace(row.job)}</div>}</td>
                          <td data-label="Waiting on">{row.missing.join(' and ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
