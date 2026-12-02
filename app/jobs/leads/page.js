'use client';
import { Suspense } from 'react';
import LeadsBoard from '../../../components/v2/LeadsBoard';
import ClassicLeads from '../../../components/leads/ClassicLeads';
import { useLayout } from '../../../lib/useLayout';

function Leads() {
  const { on } = useLayout();
  return on ? <LeadsBoard /> : <ClassicLeads />;
}

export default function LeadsPage() {
  return <Suspense fallback={null}><Leads /></Suspense>;
}
