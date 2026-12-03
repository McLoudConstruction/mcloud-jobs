'use client';
// This person's display preference: bigger buttons and text.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { supabase } from './supabaseClient';

const KEY = 'mc-layout';
const EVENT = 'mc-layout-change';
// Applied before the first paint so a remembered layout does not flash.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;
export const resolveLayout = mine => ({ big: !!mine?.big_targets });

let cached = null; // shared by every screen in this visit

function remembered() {
  try { return JSON.parse(window.localStorage.getItem(KEY)) || null; } catch { return null; }
}

async function read() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const mine = await supabase.from('staff_preferences').select('*').eq('user_id', session.user.id).maybeSingle();
  if (mine.error) return null;
  return { ...resolveLayout(mine.data), userId: session.user.id };
}

export function useLayout() {
  const [state, setState] = useState(() => cached || { big: false });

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
      try { window.localStorage.setItem(KEY, JSON.stringify({ big: next.big })); } catch { /* private window */ }
      apply(next);
    }).catch(() => {});
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => { live = false; window.removeEventListener(EVENT, refresh); };
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-big', !!state.big);
  }, [state.big]);

  const save = useCallback(async patch => {
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from('staff_preferences').upsert({ user_id: session.user.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw new Error(error.message);
    cached = null;
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { ...state, save };
}
