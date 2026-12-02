'use client';
// Is the redesigned subcontractor portal switched on? null while asking.
// Anything that goes wrong (including a database that has not had migration
// 211 yet) means no, so the earlier screens keep working.
import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

// The answer already had in this visit, so moving between pages does not blink.
let known = null;

export default function useSubV2() {
  const [on, setOn] = useState(known);
  useEffect(() => {
    if (known !== null) { setOn(known); return undefined; }
    let live = true;
    const answer = value => { if (live) setOn(value); };
    supabase.rpc('sub_portal_v2_enabled').then(({ data, error }) => {
      if (!error) known = !!data;
      answer(!error && !!data);
    }, () => answer(false));
    return () => { live = false; };
  }, []);
  return on;
}
