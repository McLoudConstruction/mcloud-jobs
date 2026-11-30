'use client';
// Whether the new layout is on for this person: their own choice if they made
// one, otherwise the company switch. Off until migration 198 is run.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { supabase } from './supabaseClient';

const KEY = 'mc-layout';
const EVENT = 'mc-layout-change';
// Applied before the first paint so a remembered layout does not flash.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;
export const resolveLayout = (company, mine) => ({
  on: mine?.new_layout ?? !!company?.feature_new_layout,
  big: !!mine?.big_targets,
  available: company ? 'feature_new_layout' in company : false,
});

let cached = null; // shared by every screen in this visit

function remembered() {
  try { return JSON.parse(window.localStorage.getItem(KEY)) || null; } catch { return null; }
}

async function read() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const [company, mine] = await Promise.all([
    supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
    supabase.from('staff_preferences').select('*').eq('user_id', session.user.id).maybeSingle(),
  ]);
  if (company.error) return null;
  return { ...resolveLayout(company.data, mine.data), mine: mine.data || null, userId: session.user.id };
}

export function useLayout() {
  const [state, setState] = useState(() => cached || { on: false, big: false, available: false });

  useBeforePaint(() => {
    const known = cached || remembered();
    if (known) setState(known);
  }, []);

  useEffect(() => {
    let live = true;
    const apply = next => { if (live) setState(next); };
    const refresh = () => read().then(next => {
      if (!next) return;
      cached = next;
      try { window.localStorage.setItem(KEY, JSON.stringify({ on: next.on, big: next.big, available: next.available })); } catch { /* private window */ }
      apply(next);
    }).catch(() => {});
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => { live = false; window.removeEventListener(EVENT, refresh); };
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-big', !!(state.on && state.big));
  }, [state.on, state.big]);

  const save = useCallback(async patch => {
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from('staff_preferences').upsert({ user_id: session.user.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw new Error(error.message);
    cached = null;
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { ...state, save };
}

export const layoutChanged = () => { cached = null; if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT)); };
