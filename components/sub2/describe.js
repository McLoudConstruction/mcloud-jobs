// Turns a thing waiting on the sub into the words and link that show it.
import { fmtDay, fmtTime } from '../../lib/sub/i18n';
import { daysFrom } from '../../lib/sub/logic';
import { fmtMoney } from '../../lib/format';
import { jobName, jobLine } from './names';

export function dueText(lang, t, date) {
  if (!date) return '';
  const left = daysFrom(new Date(), date);
  if (left < 0) return t('overdue', { date: fmtDay(lang, date) });
  if (left === 0) return t('dueToday');
  if (left === 1) return t('dueTomorrow');
  return t('dueOn', { date: fmtDay(lang, date) });
}

export function describe(item, { lang, t, tOr, jobs }) {
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  const wo = item.workOrder;
  switch (item.type) {
    case 'docFix':
      return { red: true, kind: t('doDocFix'), title: tOr(`doc_${item.doc.doc_type}`, t('doc_other')), meta: tOr(`dst_${item.doc.status}`, item.doc.status), button: t(item.doc.doc_type === 'agreement' ? 'readSign' : 'doDocFixGo'), href: '/sub-portal/settings#docs' };
    case 'docExpiring':
      return { kind: t('doDocSoon'), title: tOr(`doc_${item.doc.doc_type}`, t('doc_other')), meta: item.date ? t('expiresOn', { date: fmtDay(lang, item.date) }) : '', button: t('doDocSoonGo'), href: '/sub-portal/settings#docs' };
    case 'newTime': {
      const r = item.request;
      return { kind: t('doNewTime'), title: [fmtDay(lang, r.suggested_date), r.suggested_time ? fmtTime(lang, r.suggested_time) : ''].filter(Boolean).join(', '), meta: join(tOr(`event_${r.event_type}`, t('event_other')), r.description), button: t('doNewTimeGo'), href: '/sub-portal/calendar' };
    }
    case 'signOrder':
      return { kind: t('doSignOrder'), title: jobName(jobs[wo.job_id], t), meta: join(wo.description, dueText(lang, t, item.date)), money: fmtMoney(wo.amount), button: t('doSignOrderGo'), href: `/sub-portal/work-orders/${wo.id}` };
    case 'bid':
      return { kind: t('doBid'), title: item.rfp.title, meta: join(jobLine(jobs[item.rfp.job_id], t), item.date ? t('bidDue', { date: fmtDay(lang, item.date) }) : ''), button: t('doBidGo'), href: `/sub-portal/rfps/${item.rfp.id}` };
    case 'waiver': {
      const w = item.waiver;
      return { kind: t('doWaiver'), title: jobName(jobs[w.job_id], t), meta: join(item.date ? t('signBy', { date: fmtDay(lang, item.date) }) : '', w.through_date ? t('throughDate', { date: fmtDay(lang, w.through_date) }) : ''), money: fmtMoney(w.payment_amount), button: t('doWaiverGo'), href: `/sub-portal/waivers?open=${w.id}` };
    }
    case 'invoice':
      return { kind: t('doInvoice'), title: jobName(jobs[wo.job_id], t), meta: wo.description, money: fmtMoney(wo.amount), button: t('doInvoiceGo'), href: `/sub-portal/work-orders/${wo.id}#invoice` };
    case 'punch': {
      const p = item.punch;
      const urgent = p.priority === 'urgent';
      return { red: urgent, kind: t(urgent ? 'doPunchUrgent' : p.kind === 'warranty' ? 'doWarranty' : 'doPunch'), title: p.title, meta: join(jobLine(jobs[p.job_id], t), dueText(lang, t, item.date)), button: t('doPunchGo'), href: `/sub-portal/punch?item=${p.id}` };
    }
    default:
      return { kind: t('doMessages'), title: t('doMessagesCount', { n: item.count }), button: t('doMessagesGo'), href: '/sub-portal/messages' };
  }
}
