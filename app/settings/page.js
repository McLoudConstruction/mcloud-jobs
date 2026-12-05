'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { OLD_SETTINGS_TABS } from '../../lib/settingsSections';
import SettingsShell from '../../components/settings/SettingsShell';
import LoadingScreen from '../../components/LoadingScreen';

// Links made before each section had its own address carry ?tab=. Send them on,
// keeping anything else in the address.
function SettingsIndex() {
  const router = useRouter();
  const params = useSearchParams();
  const [target] = useState(() => {
    const to = OLD_SETTINGS_TABS[params.get('tab')];
    if (!to) return null;
    const rest = new URLSearchParams(params.toString());
    rest.delete('tab');
    return rest.size ? `${to}?${rest}` : to;
  });
  useEffect(() => { if (target) router.replace(target); }, [target, router]);
  if (target) return <LoadingScreen />;
  return <SettingsShell section={null} />;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsIndex />
    </Suspense>
  );
}
