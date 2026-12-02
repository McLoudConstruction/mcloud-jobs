'use client';
// English or Spanish. The choice is kept on the device, and on the login once
// signed in.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { LANG_KEY, LANGS, translate, wordOr } from '../../lib/sub/i18n';
import { supabase } from '../../lib/supabaseClient';

function stored() {
  try { const v = window.localStorage.getItem(LANG_KEY); return LANGS.includes(v) ? v : null; } catch { return null; }
}

export function useLang(saved) {
  const [lang, setState] = useState('en');
  useEffect(() => {
    const browser = (window.navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
    setState(stored() || (LANGS.includes(saved) ? saved : browser));
  }, [saved]);
  useEffect(() => { document.documentElement.lang = lang; return () => { document.documentElement.lang = 'en'; }; }, [lang]);

  const setLang = useCallback((next, { signedIn = false } = {}) => {
    setState(next);
    try { window.localStorage.setItem(LANG_KEY, next); } catch { /* private browsing */ }
    if (signedIn) supabase.rpc('set_sub_portal_language', { language_in: next }).then(() => {}, () => {});
  }, []);

  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);
  const tOr = useCallback((key, fallback) => wordOr(lang, key, fallback), [lang]);
  return useMemo(() => ({ lang, setLang, t, tOr }), [lang, setLang, t, tOr]);
}
