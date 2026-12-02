'use client';
// One list of everything to do: bid requests, work orders and punch items.
import { Fragment, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import SubShell, { useSub } from './SubShell';
import { Section, Rows, Row, Segmented } from './ui';
import { PunchDetail } from './parts';
import { dueText } from './describe';
import { jobName, jobLine } from './names';
import { workList } from '../../lib/sub/logic';
import { fmtDay } from '../../lib/sub/i18n';
import { fmtMoney } from '../../lib/format';

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = window.matchMedia('(min-width: 900px)');
    const set = () => setWide(q.matches);
    set();
    q.addEventListener('change', set);
    return () => q.removeEventListener('change', set);
  }, []);
  return wide;
}

export function presentWork(row, sub) {
  const { t, lang, jobs } = sub;
  const stepKey = row.kind === 'punch' && row.step === 'declined' ? 'step_punchDeclined' : `step_${row.step}`;
  const tone = row.needsYou ? 'tan' : ['paid', 'won', 'verified'].includes(row.step) ? 'green' : '';
  const next = !row.needsYou ? t('next_view') : t(`next_${row.step}`);
  const href = row.kind === 'order' ? `/sub-portal/work-orders/${row.id}${row.step === 'toInvoice' ? '#invoice' : ''}` : row.kind === 'bid' ? `/sub-portal/rfps/${row.id}` : null;
  const kind = row.kind === 'bid' ? t('kindBid') : row.kind === 'order' ? t('kindOrder') : row.warranty ? t('kindWarranty') : t('kindPunch');
  const job = jobs[row.jobId];
  const date = row.date ? (row.needsYou ? dueText(lang, t, row.date) : t('dueOn', { date: fmtDay(lang, row.date) })) : '';
  return {
    key: `${row.kind}-${row.id}`, href, kind: row.urgent ? `${kind} · ${t('urgent')}` : kind, red: row.urgent,
    title: row.title || row.trade || kind, job, jobText: jobLine(job, t), shortJob: jobName(job, t),
    state: t(stepKey), tone, next, date, money: row.amount ? fmtMoney(row.amount) : null,
  };
}

function WorkLedger({ rows, openItem, toggle }) {
  const sub = useSub();
  const { t, role } = sub;
  const admin = role === 'admin';
  return (
    <table className="sb-ledger">
      <thead><tr><th>{t('colJob')}</th><th>{t('colStep')}</th><th>{t('colDate')}</th>{admin && <th className="num">{t('colAmount')}</th>}<th>{t('colNext')}</th></tr></thead>
      <tbody>
        {rows.map(row => {
          const p = presentWork(row, sub);
          return (
            <Fragment key={p.key}>
              <tr className={row.finished ? 'done' : ''}>
                <td className="what"><span className={`sb-kind${p.red ? ' red' : ''}`}>{p.kind}</span><br />{p.title}<small>{p.jobText}</small></td>
                <td><span className={`sb-state ${p.tone}`}>{p.state}</span></td>
                <td>{p.date}</td>
                {admin && <td className="num">{p.money ? <span className="sb-money">{p.money}</span> : null}</td>}
                <td>
                  {p.href ? <Link className={`sb-btn small${row.needsYou ? ' primary' : ''}`} href={p.href}>{p.next}</Link>
                    : <button type="button" className={`sb-btn small${row.needsYou ? ' primary' : ''}`} aria-expanded={openItem === row.id} onClick={() => toggle(row.id)}>{p.next}</button>}
                </td>
              </tr>
              {row.kind === 'punch' && openItem === row.id && <tr><td colSpan={admin ? 5 : 4}><div style={{ maxWidth: 620 }}><PunchDetail item={row.item} /></div></td></tr>}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function WorkRows({ rows, openItem, toggle }) {
  const sub = useSub();
  return (
    <ul className="sb-rows">
      {rows.map(row => {
        const p = presentWork(row, sub);
        return (
          <li key={p.key} id={row.kind === 'punch' ? `item-${row.id}` : undefined}>
            <Row href={p.href || undefined} onClick={p.href ? undefined : () => toggle(row.id)} expanded={p.href ? undefined : openItem === row.id}
              kind={p.kind} red={p.red} title={p.title} meta={[p.jobText, p.date].filter(Boolean).join(' · ')} money={p.money} state={p.state} tone={p.tone} />
            {row.kind === 'punch' && openItem === row.id && <PunchDetail item={row.item} />}
          </li>
        );
      })}
    </ul>
  );
}

function PunchDeadlines() {
  const { t, lang, punch, punchLists, jobs } = useSub();
  return punchLists.filter(l => l.schedule_by && punch.some(p => p.job_id === l.job_id && p.kind === 'punch' && ['open', 'in_progress'].includes(p.status))).map(l => (
    <div key={l.job_id} className="pt-banner">
      <strong>{jobName(jobs[l.job_id], t)}</strong>
      <p style={{ margin: '4px 0 0' }}>{t('scheduleBy', { date: fmtDay(lang, l.schedule_by) })}{l.due_date ? ` ${t('listDue', { date: fmtDay(lang, l.due_date) })}` : ''}</p>
    </div>
  ));
}

const FILTERS = { bids: 'bid', orders: 'order', punch: 'punch' };

function Work({ initial }) {
  const sub = useSub();
  const { t, role, workOrders, rfps, punch } = sub;
  const query = useSearchParams();
  const wide = useWide();
  const asked = query.get('filter') || initial || 'all';
  const [filter, setFilter] = useState(FILTERS[asked] ? asked : 'all');
  const [openItem, setOpenItem] = useState(query.get('item'));
  useEffect(() => { if (query.get('item')) { setOpenItem(query.get('item')); setFilter('punch'); } }, [query]);
  useEffect(() => { if (openItem) document.getElementById(`item-${openItem}`)?.scrollIntoView({ block: 'start' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const all = workList({ workOrders, rfps, punch, role });
  const shown = filter === 'all' ? all : all.filter(r => r.kind === FILTERS[filter]);
  const open = shown.filter(r => !r.finished);
  const done = shown.filter(r => r.finished);
  const toggle = id => setOpenItem(openItem === id ? null : id);
  const List = wide ? WorkLedger : WorkRows;
  const options = [['all', 'filterAll'], ['bids', 'filterBids'], ['orders', 'filterOrders'], ['punch', 'filterPunch']]
    .filter(([v]) => role === 'admin' || v !== 'bids')
    .map(([value, word]) => ({ value, label: t(word) }));

  return (
    <>
      <h1 className="sb-title">{t('workTitle')}</h1>
      <Segmented label={t('workTitle')} options={options} value={filter} onChange={setFilter} />
      {(filter === 'all' || filter === 'punch') && <PunchDeadlines />}
      <Section title={t('openSection')}>
        {open.length ? <List rows={open} openItem={openItem} toggle={toggle} /> : <p className="sb-empty">{t('noWork')}</p>}
      </Section>
      {done.length > 0 && <Section title={t('doneSection')}><List rows={done} openItem={openItem} toggle={toggle} /></Section>}
    </>
  );
}

function screen(initial) {
  return function WorkScreen() {
    return <SubShell active="work"><Suspense fallback={null}><Work initial={initial} /></Suspense></SubShell>;
  };
}
export const WorkScreen = screen('all');
export const BidsScreen = screen('bids');
export const PunchScreen = screen('punch');
