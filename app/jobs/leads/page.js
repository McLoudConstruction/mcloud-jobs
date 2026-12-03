'use client';
import { Suspense } from 'react';
import LeadsBoard from '../../../components/v2/LeadsBoard';

export default function LeadsPage() {
  return <Suspense fallback={null}><LeadsBoard /></Suspense>;
}
