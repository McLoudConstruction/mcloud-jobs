'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import SubShell, { useSub } from './SubShell';
import Thread from './Thread';

function Messages() {
  const { t, company, jobs } = useSub();
  const asked = useSearchParams().get('job');
  return (
    <>
      <h1 className="sb-title">{t('messagesTitle')}</h1>
      <Thread companyId={company.id} chooseJob startJob={asked && jobs[asked] && !jobs[asked].bidOnly ? asked : ''} placeholder={t('writeMessage')} />
    </>
  );
}

export default function MessagesScreen() {
  return <SubShell active="messages"><Suspense fallback={null}><Messages /></Suspense></SubShell>;
}
