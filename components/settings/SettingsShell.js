'use client';
// Settings: a grouped list of sections beside the chosen one. On a phone the
// list is its own screen (/settings) and each section opens from it.
import Link from 'next/link';
import { useRequireAuth } from '../../lib/useAuth';
import { useStaffAuth } from '../../lib/staffAuthContext';
import { canAccessPath } from '../../lib/permissions';
import { settingsHref } from '../../lib/links';
import { SETTINGS_GROUPS, settingsSection } from '../../lib/settingsSections';
import AppShell from '../AppShell';
import LoadingScreen from '../LoadingScreen';
import AccountPanel from '../AccountPanel';
import CompanySettings from './CompanySettings';
import ConsultAvailabilityPanel from '../ConsultAvailabilityPanel';
import EstimateSettings from './EstimateSettings';
import JobSettings from './JobSettings';
import SubcontractorSettings from './SubcontractorSettings';
import EmailSettings from './EmailSettings';
import ConnectionSettings from './ConnectionSettings';
import TeamSettings from './TeamSettings';

const PANELS = {
  account: AccountPanel,
  company: CompanySettings,
  sales: ConsultAvailabilityPanel,
  estimates: EstimateSettings,
  jobs: JobSettings,
  subcontractors: SubcontractorSettings,
  email: EmailSettings,
  connections: ConnectionSettings,
  team: TeamSettings,
};

// section is null on /settings itself, which shows My account beside the list
// on a computer and only the list on a phone.
export default function SettingsShell({ section }) {
  const { session, loading } = useRequireAuth();
  const { role } = useStaffAuth();
  if (loading || !session) return <LoadingScreen />;

  const key = section || 'account';
  const current = settingsSection(key);
  const Panel = PANELS[key];
  const groups = SETTINGS_GROUPS
    .map(g => ({ ...g, sections: g.sections.filter(s => canAccessPath(role, settingsHref(s.key))) }))
    .filter(g => g.sections.length);
  // Someone who only has My account needs no menu.
  const menu = groups.some(g => g.sections.some(s => s.key !== 'account'));

  return (
    <AppShell>
      <div className={`container set-wrap ${menu ? '' : 'set-solo'} ${section ? 'set-chosen' : 'set-index'}`}>
        {menu && (
          <nav className="set-nav" aria-label="Settings sections">
            <h1>Settings</h1>
            {groups.map(g => (
              <div key={g.label} className="set-group">
                <div className="set-group-label">{g.label}</div>
                {g.sections.map(s => (
                  <Link key={s.key} href={settingsHref(s.key)} className={`set-link ${s.key === key ? 'active' : ''}`} aria-current={s.key === key ? 'page' : undefined}>
                    <b>{s.label}</b><small>{s.blurb}</small>
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        )}
        <section className="set-body" aria-labelledby="set-title">
          {menu && section && <Link href={settingsHref()} className="set-back">‹ All settings</Link>}
          <h2 id="set-title">{current.label}</h2>
          <Panel key={key} session={session} />
        </section>
      </div>
    </AppShell>
  );
}
