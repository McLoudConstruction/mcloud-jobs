'use client';
// Money overview: the one number, the sentence behind it, the year by month,
// then a line per job.
import { useState } from 'react';
import Link from 'next/link';
import { jobHref } from '../../lib/links';
import { moneyLede, wholeDollars, plural } from '../../lib/ledes';
import { projectNumber } from '../../lib/constants';
import Lede from './Lede';
import SectionHead from './SectionHead';
import { companyPlace } from '../../lib/names';

const SHOWN = 6;
const percent = v => `${v.toFixed(1)}%`;

function Chart({ months, current }) {
  const peak = Math.max(1, ...months.map(m => Math.max(m.revenue, m.income)));
  const height = v => (v > 0 ? Math.max(3, Math.round((v / peak) * 100)) : 0);
  return (
    <div>
      <div className="lt-legend" aria-hidden="true"><span><i /> Revenue (sold)</span><span><i className="in" /> Income (collected)</span></div>
      <div className="lt-chart" role="img" aria-label={`By month: ${months.filter(m => m.revenue || m.income).map(m => `${m.label} revenue ${wholeDollars(m.revenue)}, income ${wholeDollars(m.income)}`).join('; ') || 'nothing yet this year'}`}>
        {months.map(m => (
          <div key={m.key} className={`lt-month ${m.key === current ? 'now' : ''}`} title={`${m.label}: revenue ${wholeDollars(m.revenue)}, income ${wholeDollars(m.income)}`}>
            <div className="lt-bars"><i style={{ height: `${height(m.revenue)}%` }} /><i className="in" style={{ height: `${height(m.income)}%` }} /></div>
            <span>{m.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MoneyLight({ ready, money, drillDown, setDrillDown, details, onExport }) {
  const [all, setAll] = useState(false);
  const costs = money.actualCosts + money.committedCosts;
  const strip = [
    { key: 'revenue', label: 'Revenue YTD', value: money.revenueYtd, sub: `${wholeDollars(money.revenueMtd)} this month` },
    { key: 'income', label: 'Income YTD', value: money.incomeYtd, sub: `${wholeDollars(money.incomeMtd)} this month` },
    { key: 'costs', label: 'Total job costs', value: costs, sub: `${wholeDollars(money.committedCosts)} committed` },
    { key: 'ar', label: 'Open AR', value: money.openAR, sub: 'Owed by customers' },
    { key: 'ap', label: 'Open AP', value: money.openAP, sub: 'Owed to subs and vendors' },
  ];
  const rows = all ? money.rows : money.rows.slice(0, SHOWN);
  const show = v => (ready ? wholeDollars(v) : '…');

  return (
    <div className="container lt">
      <h1 className="lt-sr">Money</h1>
      <div className="lt-hero">
        <div>
          <div className="lt-eyebrow tan">Gross profit · {money.year} to date</div>
          <div className={`lt-big ${money.grossProfit < 0 ? 'neg' : ''}`}>{show(money.grossProfit)}</div>
          {ready && <Lede parts={moneyLede({ revenue: money.revenueYtd, income: money.incomeYtd, costs, receivable: money.openAR, payable: money.openAP })} />}
        </div>
        <Chart months={money.months} current={new Date().getMonth()} />
      </div>

      <div className="lt-strip">
        {strip.map(s => (
          <button key={s.key} type="button" aria-pressed={drillDown === s.key} onClick={() => setDrillDown(drillDown === s.key ? null : s.key)}>
            <span className="lt-eyebrow">{s.label}</span><span className="lt-v">{show(s.value)}</span><small>{s.sub}</small>
          </button>
        ))}
      </div>
      <div className="lt-sub" style={{ marginTop: 8 }}>Gross profit is income less actual costs. Revenue is the contract price in the month a job is approved. Select a number to see what is in it.</div>

      {details}

      <section aria-labelledby="money-jobs">
        <SectionHead id="money-jobs" title="Jobs: cost and margin" count={ready ? plural(money.rows.length, 'job') : null}>
          {money.rows.length > 0 && <button type="button" className="lt-sh-link" onClick={onExport}>Export spreadsheet</button>}
        </SectionHead>
        {!ready && <div className="lt-empty">Loading…</div>}
        {ready && !money.rows.length && <div className="lt-empty">No job money yet.</div>}
        {money.rows.length > 0 && (
          <div className="lt-scroll">
            <table className="lt-ledger stack">
              <thead><tr><th scope="col">Job</th><th scope="col" className="r">Contract</th><th scope="col" className="r">Billed</th><th scope="col" className="r">Collected</th><th scope="col" className="r">Costs</th><th scope="col" className="r">Margin</th></tr></thead>
              <tbody>
                {rows.map(j => (
                  <tr key={j.id}>
                    <td><Link href={jobHref(j.id, 'jobFinancials')}><span className="lt-rowtitle">{j.customer_name || 'Unnamed'}</span><span className="lt-sub">#{projectNumber(j)}{companyPlace(j) ? ` · ${companyPlace(j)}` : ''}</span></Link></td>
                    <td className="r" data-label="Contract">{j.price === null ? <span className="lt-muted">not priced</span> : j.won ? wholeDollars(j.price) : <span className="lt-muted">{wholeDollars(j.price)} est.</span>}</td>
                    <td className="r" data-label="Billed">{wholeDollars(j.billed)}</td>
                    <td className="r" data-label="Collected">{wholeDollars(j.collected)}</td>
                    <td className="r" data-label="Costs">{wholeDollars(j.total)}</td>
                    <td className="r" data-label="Margin">
                      {j.total > 0 && j.marginPercent !== null
                        ? <span style={{ color: j.margin < 0 ? 'var(--lt-red)' : undefined }}>{percent(j.marginPercent)}<span className="lt-sub" style={{ display: 'block' }}>{wholeDollars(j.margin)}</span></span>
                        : <span className="lt-sub">no costs logged</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{money.rows.length > SHOWN ? <button type="button" className="lt-text" onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show ${money.rows.length - SHOWN} more`}</button> : <span className="lt-eyebrow">Totals</span>}</td>
                  <td className="r" data-label="Contract, won">{wholeDollars(money.totals.contract)}</td>
                  <td className="r" data-label="Billed">{wholeDollars(money.totals.billed)}</td>
                  <td className="r" data-label="Collected">{wholeDollars(money.totals.collected)}</td>
                  <td className="r" data-label="Costs">{wholeDollars(money.totals.costs)}</td>
                  <td className="r" data-label="Margin">{money.totals.marginPercent === null ? <span className="lt-sub">no costs logged</span> : percent(money.totals.marginPercent)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
