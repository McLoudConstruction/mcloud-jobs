'use client';
// The subcontractor application. The same questions as before, in the new
// frame and in either language. Service names are stored in English.
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import OutShell from './OutShell';
import PolicyList from './PolicyList';
import { startingRows, formProblem, answeredPolicies } from '../../lib/insurancePolicies';
import { useLang } from './lang';
import { serviceName } from '../../lib/sub/i18n';
import { SERVICES_OFFERED } from '../../lib/constants';

const EMPTY = { companyName: '', contactName: '', contactPhone: '', contactEmail: '', street: '', unit: '', city: '', state: '', zip: '', servicesOffered: [], notes: '', hasLicense: true };
const NEEDED = ['companyName', 'contactName', 'contactPhone', 'contactEmail', 'street', 'city', 'state', 'zip'];

export function ApplyScreen() {
  const words = useLang();
  const { t, lang } = words;
  const { token } = useParams();
  const [status, setStatus] = useState('loading');
  const [form, setForm] = useState(EMPTY);
  const [rows, setRows] = useState(startingRows);
  const [openRow, setOpenRow] = useState('gl');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/subcontractor-application?token=${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) { setStatus('invalid'); return; }
      if (data.application.status !== 'invited') { setStatus('already'); return; }
      setForm(f => ({ ...f, companyName: data.application.company_name || data.application.invited_company_hint || '', contactEmail: data.application.contact_email || data.application.invited_email || '' }));
      setStatus('ready');
    } catch {
      setStatus('invalid');
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    const missing = NEEDED.find(k => !String(form[k]).trim());
    if (missing) {
      setError(`${t(LABELS[missing])}: ${t('required')}`);
      document.getElementById(`ap-${missing}`)?.focus();
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(form.contactEmail.trim())) { setError(`${t('contactEmail')}: ${t('required')}`); document.getElementById('ap-contactEmail')?.focus(); return; }
    if (!form.servicesOffered.length) { setError(t('needService')); return; }
    const bad = formProblem(rows);
    if (bad) {
      const what = bad.problem === 'answer' ? t('polAnswer') : `${t(FIELD_WORDS[bad.field])}: ${t(bad.problem === 'order' ? 'polOrder' : 'required')}`;
      setError(`${t(`pol_${bad.row.type}`)}. ${what}`);
      setOpenRow(bad.row.id);
      setTimeout(() => document.getElementById(`pol-${bad.row.id}-${bad.field}`)?.focus(), 50);
      return;
    }
    const insurancePolicies = answeredPolicies(rows);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/public/subcontractor-application', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...form, insurancePolicies }) });
      const data = await res.json();
      if (res.status === 409) { setStatus('already'); return; }
      if (!res.ok) throw new Error(data.error);
      setStatus('sent');
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err.message || t('loadFailed'));
    } finally {
      setBusy(false);
    }
  }

  const field = (key, extra = {}) => (
    <div>
      <label htmlFor={`ap-${key}`}>{t(LABELS[key])}{NEEDED.includes(key) ? ' *' : ''}</label>
      <input id={`ap-${key}`} value={form[key]} onChange={e => set(key, e.target.value)} required={NEEDED.includes(key)} {...extra} />
    </div>
  );
  const message = (title, text) => <><h1 className="sb-title">{t(title)}</h1><p>{t(text)}</p></>;

  return (
    <OutShell words={words} wide className="sb-apply">
      {status === 'loading' && <p className="sb-muted" role="status">{t('loading')}</p>}
      {status === 'invalid' && message('appBadTitle', 'appBad')}
      {status === 'already' && message('appAlreadyTitle', 'appAlready')}
      {status === 'sent' && message('appSentTitle', 'appSent')}
      {status === 'ready' && (
        <>
          <p className="pt-kicker">{t('applyKicker')}</p>
          <h1 className="sb-title">{t('applyTitle')}</h1>
          <p>{t('applySub')}</p>
          <form onSubmit={submit} noValidate>
            <div className="sb-h2"><h2>{t('applyCompany')}</h2></div>
            <div className="sb-two">{field('companyName', { autoComplete: 'organization' })}{field('contactName', { autoComplete: 'name' })}</div>
            <div className="sb-two">{field('contactPhone', { type: 'tel', autoComplete: 'tel' })}{field('contactEmail', { type: 'email', autoComplete: 'email' })}</div>
            <div className="sb-h2"><h2>{t('companyAddress')}</h2></div>
            <div className="sb-street">{field('street', { autoComplete: 'address-line1' })}{field('unit', { autoComplete: 'address-line2' })}</div>
            <div className="sb-three">{field('city', { autoComplete: 'address-level2' })}{field('state', { autoComplete: 'address-level1' })}{field('zip', { autoComplete: 'postal-code', inputMode: 'numeric' })}</div>
            <div className="sb-h2"><h2>{t('services')} *</h2></div>
            <div className="sb-checks">
              {SERVICES_OFFERED.map(s => (
                <label key={s} className="sb-check">
                  <input type="checkbox" checked={form.servicesOffered.includes(s)} onChange={() => set('servicesOffered', form.servicesOffered.includes(s) ? form.servicesOffered.filter(x => x !== s) : [...form.servicesOffered, s])} />
                  {serviceName(lang, s)}
                </label>
              ))}
            </div>
            <div className="sb-h2"><h2>{t('documentation')}</h2></div>
            <p className="sb-muted sb-small">{t('agentHelp')}</p>
            <PolicyList t={t} rows={rows} onChange={setRows} open={openRow} onOpen={setOpenRow} />
            <label className="sb-check"><input type="checkbox" checked={form.hasLicense} onChange={e => set('hasLicense', e.target.checked)} />{t('holdLicense')}</label>
            <label htmlFor="ap-notes">{t('anythingElse')}</label>
            <textarea id="ap-notes" value={form.notes} onChange={e => set('notes', e.target.value)} />
            {error && <p className="sb-error" role="alert">{error}</p>}
            <div className="sb-actions"><button type="submit" className="sb-btn primary" disabled={busy}>{busy ? t('sending') : t('submitApp')}</button></div>
          </form>
        </>
      )}
    </OutShell>
  );
}

const LABELS = { companyName: 'companyName', contactName: 'contactName', contactPhone: 'contactPhone', contactEmail: 'contactEmail', street: 'street', unit: 'unit', city: 'city', state: 'state', zip: 'zip' };
const FIELD_WORDS = { exempt_code: 'polExemptWhy', exempt_note: 'polExplain', policy_number: 'policy', carrier: 'carrier', agent_name: 'agentName', agent_phone: 'agentPhone', agent_email: 'agentEmail', issue_date: 'polIssued', effective_date: 'polEffective', expiry_date: 'polExpiry' };

export function ApplyStartScreen() {
  const words = useLang();
  const { t } = words;
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch('/api/public/subcontractor-application/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (live) router.replace(`/subcontractor-apply/${data.token}`);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => { live = false; };
  }, [router]);
  return <OutShell words={words}><h1 className="sb-title">{t('applyTitle')}</h1><p role="status">{t(failed ? 'appStartFailed' : 'appStarting')}</p></OutShell>;
}
