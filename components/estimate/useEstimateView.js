'use client';
// Which way the estimate is being read: the one page letter, or section by
// section. Printing always uses the letter. A screen too small for the price
// section falls back to the letter until the window changes width.
import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { resolveView, VIEW_KEY } from '../../lib/pagedEstimate';

const read = () => { try { return window.localStorage.getItem(VIEW_KEY); } catch { return null; } };
const save = v => { try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* kept for this visit only */ } };
const inBrowser = () => typeof window !== 'undefined';

export default function useEstimateView() {
  const [choice, setChoice] = useState(() => (inBrowser() ? resolveView(window.location.search, read()) : 'scroll'));
  // True once this browser has used the section view, so it can get back to it.
  const [known, setKnown] = useState(() => inBrowser() && (!!read() || choice === 'paged'));
  const [tooSmall, setTooSmall] = useState(null);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('view')) save(choice);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const before = () => {
      flushSync(() => setPrinting(true));
      document.querySelectorAll('img[loading="lazy"]').forEach(img => { img.loading = 'eager'; });
    };
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);

  useEffect(() => {
    if (tooSmall === null) return undefined;
    const check = () => { if (window.innerWidth !== tooSmall) setTooSmall(null); };
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [tooSmall]);

  const choose = useCallback(next => {
    save(next);
    setChoice(next);
    setKnown(true);
    setTooSmall(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    url.hash = '';
    window.history.replaceState(window.history.state, '', url);
    window.scrollTo(0, 0);
  }, []);

  const noFit = useCallback(() => { setTooSmall(window.innerWidth); window.scrollTo(0, 0); }, []);

  return {
    paged: choice === 'paged' && tooSmall === null && !printing,
    known,
    tooSmall: tooSmall !== null,
    showPaged: useCallback(() => choose('paged'), [choose]),
    showLetter: useCallback(() => choose('scroll'), [choose]),
    noFit,
  };
}
