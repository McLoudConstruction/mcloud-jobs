'use client';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { settingsSection } from '../../../lib/settingsSections';
import SettingsShell from '../../../components/settings/SettingsShell';

export default function SettingsSectionPage({ params }) {
  if (!settingsSection(params.section)) notFound();
  return (
    <Suspense fallback={null}>
      <SettingsShell section={params.section} />
    </Suspense>
  );
}
