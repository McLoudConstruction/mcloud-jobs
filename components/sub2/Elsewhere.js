'use client';
// A link to something that is not in the company on screen. If it belongs to
// another company this email is on, switch to that one. Otherwise say so.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { COMPANY_KEY } from '../../lib/sub/data';
import { useSub } from './SubShell';

export default function Elsewhere({ table, id }) {
  const { t, company, memberships, reload } = useSub();
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await supabase.from(table).select('company_id').eq('id', id).maybeSingle();
      if (!live) return;
      if (data && data.company_id !== company.id && memberships.some(m => m.company_id === data.company_id)) {
        try { window.localStorage.setItem(COMPANY_KEY, data.company_id); } catch { /* private browsing */ }
        reload();
        return;
      }
      setLooked(true);
    })();
    return () => { live = false; };
  }, [table, id, company.id, memberships, reload]);
  if (!looked) return <p className="pt-center sb-muted" role="status">{t('loading')}</p>;
  return <div className="pt-center"><p>{t('notFound')}</p><Link className="sb-btn" href="/sub-portal/dashboard">{t('tabToday')}</Link></div>;
}
