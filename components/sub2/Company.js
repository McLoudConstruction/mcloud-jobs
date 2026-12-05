'use client';
// Company: documents and team logins for an Owner or Manager. Every login gets
// language, password and sign out here.
import { useCallback, useEffect, useState } from 'react';
import SubShell, { useSub } from './SubShell';
import { Section, Segmented, useConfirm } from './ui';
import Docs from './Docs';
import PushSection from './PushSection';
import { COMPANY_KEY } from '../../lib/sub/data';
import { supabase } from '../../lib/supabaseClient';

function Password() {
  const { t, session } = useSub();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);

  async function save(e) {
    e.preventDefault();
    setOk(false);
    if (value.length < 6) { setError(t('passwordShort')); return; }
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.updateUser({ password: value });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setValue('');
    setOk(true);
  }

  return (
    <Section title={t('passwordTitle')} id="password">
      <p className="sb-muted sb-small" style={{ marginTop: 8 }}>{t('passwordHelp', { email: session.user.email })}</p>
      <form onSubmit={save} noValidate>
        <label htmlFor="myPassword">{t('newPassword')}</label>
        <input id="myPassword" type="password" autoComplete="new-password" value={value} onChange={e => setValue(e.target.value)} />
        {error && <p className="sb-error" role="alert">{error}</p>}
        {ok && <p className="sb-ok" role="status">{t('passwordSet')}</p>}
        <div className="sb-actions"><button type="submit" className="sb-btn" disabled={busy || !value}>{busy ? t('saving') : t('setPassword')}</button></div>
      </form>
    </Section>
  );
}

function Teammate({ row, mine }) {
  const { t, session } = useSub();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [confirm, confirmNode] = useConfirm(t);

  async function remove() {
    if (!(await confirm(t('removeLogin'), t('remove')))) return;
    const { error: err } = await supabase.rpc('remove_sub_portal_user', { target_id: row.id });
    if (err) setError(err.message);
    else window.dispatchEvent(new Event('sub-roster'));
  }

  async function save(e) {
    e.preventDefault();
    if (value.length < 6) { setError(t('passwordShort')); return; }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/sub-portal/set-crew-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: session.access_token, targetEmail: row.email, newPassword: value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setValue('');
      setOpen(false);
      setOk(t('passwordSetFor', { email: row.email }));
    } catch (err) {
      setError(err.message || t('loadFailed'));
    }
    setBusy(false);
  }

  return (
    <li style={{ padding: '12px 0' }}>
      <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{row.email} {mine ? <span className="sb-muted">{t('thisIsYou')}</span> : null}</div>
      <div className="sb-state">{t(row.role === 'admin' ? 'roleAdmin' : 'roleCrew')}</div>
      {!mine && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <button type="button" className="sb-btn small" aria-expanded={open} onClick={() => { setOpen(!open); setError(''); setOk(''); }}>{t('setPassword')}</button>
          <button type="button" className="sb-btn small danger" onClick={remove}>{t('remove')}</button>
        </div>
      )}
      {open && (
        <form onSubmit={save} noValidate>
          <label htmlFor={`pw-${row.id}`}>{t('newPasswordFor', { email: row.email })}</label>
          <input id={`pw-${row.id}`} type="password" autoComplete="new-password" value={value} onChange={e => setValue(e.target.value)} />
          <div className="sb-actions"><button type="submit" className="sb-btn small" disabled={busy || !value}>{busy ? t('saving') : t('save')}</button></div>
        </form>
      )}
      {ok && <p className="sb-ok" role="status">{ok}</p>}
      {error && <p className="sb-error" role="alert">{error}</p>}
      {confirmNode}
    </li>
  );
}

function Team() {
  const { t, company, session } = useSub();
  const [roster, setRoster] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('crew');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('sub_portal_users').select('*').eq('company_id', company.id).order('created_at', { ascending: true });
    if (err) setError(err.message);
    else setRoster(data || []);
  }, [company.id]);

  useEffect(() => {
    load();
    window.addEventListener('sub-roster', load);
    return () => window.removeEventListener('sub-roster', load);
  }, [load]);

  async function add(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('add_sub_portal_user', { target_company_id: company.id, new_email: email.trim(), new_role: role });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setEmail('');
    setRole('crew');
    load();
  }

  const me = session.user.email.toLowerCase();
  return (
    <Section title={t('teamTitle')}>
      <p className="sb-muted sb-small" style={{ marginTop: 8 }}>{t('teamHelp')}</p>
      <ul className="sb-rows">{roster.map(r => <Teammate key={r.id} row={r} mine={r.email.toLowerCase() === me} />)}</ul>
      <form onSubmit={add}>
        <label htmlFor="tmEmail">{t('addLogin')}: {t('email')}</label>
        <input id="tmEmail" type="email" value={email} onChange={e => setEmail(e.target.value)} />
        <Segmented label={t('addLogin')} value={role} onChange={setRole} options={[{ value: 'crew', label: t('roleCrew') }, { value: 'admin', label: t('roleAdmin') }]} />
        {error && <p className="sb-error" role="alert">{error}</p>}
        <div className="sb-actions"><button type="submit" className="sb-btn" disabled={busy || !email.trim()}>{busy ? t('saving') : t('add')}</button></div>
      </form>
    </Section>
  );
}

function Company() {
  const { t, lang, setLang, role, company, memberships, session, signOut, reload } = useSub();
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) { const timer = setTimeout(() => document.getElementById(id)?.scrollIntoView(), 250); return () => clearTimeout(timer); }
    return undefined;
  }, []);

  function switchCompany(id) {
    try { window.localStorage.setItem(COMPANY_KEY, id); } catch { /* private browsing */ }
    reload();
  }

  return (
    <>
      <h1 className="sb-title">{t(role === 'admin' ? 'company' : 'account')}</h1>
      <p className="sb-muted">{company.company_name}<br />{t('signedInAs', { email: session.user.email })}</p>
      {memberships.length > 1 && (
        <>
          <label htmlFor="whichCo">{t('whichCompany')}</label>
          <select id="whichCo" value={company.id} onChange={e => switchCompany(e.target.value)}>
            {memberships.map(m => <option key={m.company_id} value={m.company_id}>{m.companies.company_name}</option>)}
          </select>
        </>
      )}
      <Section title={t('language')}>
        <Segmented label={t('language')} value={lang} onChange={v => setLang(v, { signedIn: true })} options={[{ value: 'en', label: 'English' }, { value: 'es', label: 'Español' }]} />
      </Section>
      {role === 'admin' && <Docs />}
      {role === 'admin' && <Team />}
      <PushSection />
      <Password />
      <div className="sb-actions" style={{ marginTop: 28 }}><button type="button" className="sb-btn" onClick={signOut}>{t('signOut')}</button></div>
    </>
  );
}

export default function CompanyScreen() {
  return <SubShell active="company"><Company /></SubShell>;
}
