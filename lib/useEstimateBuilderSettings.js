'use client';
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { COMPANY_MARGIN_PERCENT } from './redesign/pricing';

// The one screen estimate is the main estimating tool. This loads the company
// pricing defaults that come with it; both are empty until they have loaded.
export function useEstimateBuilderSettings() {
  const [value, setValue] = useState({ on: false, defaults: {} });
  useEffect(() => {
    let cancelled = false;
    supabase.from('app_settings').select('*').eq('id', 1).maybeSingle().then(({ data }) => {
      if (cancelled || !data) return;
      setValue({
        on: true,
        defaults: {
          companyMarginPercent: data.default_margin_percent ?? COMPANY_MARGIN_PERCENT,
          companyTaxPercent: data.default_material_tax_percent ?? 0,
        },
      });
    });
    return () => { cancelled = true; };
  }, []);
  return value;
}
