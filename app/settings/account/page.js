'use client';
import SettingsShell from '../../../components/settings/SettingsShell';

// Open to every staff role (see lib/permissions.js). The rest of Settings is
// Owner only.
export default function AccountPage() {
  return <SettingsShell section="account" />;
}
