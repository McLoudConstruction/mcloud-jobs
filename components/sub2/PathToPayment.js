'use client';
// Where one work order stands on the way to being paid. Owner or Manager only.
import Link from 'next/link';
import { useSub } from './SubShell';
import { pathToPayment } from '../../lib/sub/logic';
import { fmtDay } from '../../lib/sub/i18n';

export default function PathToPayment({ workOrder }) {
  const { t, tOr, lang, waivers, summary } = useSub();
  const steps = pathToPayment(workOrder, { waivers, summary });
  const names = docs => (docs || []).map(d => tOr(`doc_${d.doc_type}`, t('doc_other'))).join(', ');

  function detail(s) {
    if (s.key === 'docs') {
      if (s.state === 'required') return { text: t('docsRequired', { docs: names(s.docs) }), act: <Link className="sb-btn small danger" href="/sub-portal/settings#docs">{t('doDocFixGo')}</Link> };
      if (s.state === 'waiting') return { text: t('docsPending', { docs: names(s.docs) }) };
      if (s.note === 'expiring') return { text: t('docsSoon', { docs: names(s.docs) }), act: <Link className="sb-link" href="/sub-portal/settings#docs">{t('doDocSoonGo')}</Link> };
    }
    if (s.key === 'waiver') {
      if (s.state === 'now') return { text: '', act: <Link className="sb-btn small primary" href={`/sub-portal/waivers?open=${s.waiver.id}`}>{t('doWaiverGo')}</Link> };
      if (s.note === 'questioned') return { text: t('waiverQuestioned') };
      if (s.note === 'officeSends') return { text: t('waiverLater') };
    }
    if (s.key === 'invoice' && s.state === 'now') return { text: '', act: <a className="sb-btn small primary" href="#invoice">{t('doInvoiceGo')}</a> };
    return { text: s.state === 'done' && s.date ? t('doneOn', { date: fmtDay(lang, s.date) }) : '' };
  }

  return (
    <ol className="sb-path">
      {steps.map(s => {
        const d = detail(s);
        return (
          <li key={s.key} className={`sb-step ${s.state}`}>
            <span className="sb-dot" aria-hidden="true" />
            <div className="sb-step-label">
              <span>{t(`path_${s.key}`)}</span>
              <span className={`sb-state ${s.state === 'done' ? 'green' : s.state === 'required' ? 'red' : s.state === 'now' ? 'tan' : s.state === 'waiting' ? 'amber' : ''}`}>{t(`state_${s.state}`)}</span>
            </div>
            {d.text ? <p className="sb-step-more">{d.text}</p> : null}
            {d.act ? <div className="sb-step-act">{d.act}</div> : null}
          </li>
        );
      })}
    </ol>
  );
}
