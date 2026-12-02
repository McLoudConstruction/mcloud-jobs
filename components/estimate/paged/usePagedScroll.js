'use client';
// Moving between sections. A wheel, trackpad or finger fills the progress bar
// and then the view snaps to the next section; a partial push springs back.
// A section that is taller than the screen scrolls first.
import { useCallback, useEffect, useRef, useState } from 'react';

const WHEEL = 480;     // wheel distance that fills a segment
const WHEEL_CAP = 160; // one event can never skip a section
const TOUCH = 110;     // finger travel that fills a segment
const FIELDS = 'input:not([type="radio"]):not([type="checkbox"]), textarea, select, canvas, iframe, [role="dialog"]';

const canScroll = (el, dir) => !!el && (dir > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0);

export default function usePagedScroll({ count, initial = 0, rootRef, stageRef, blocked }) {
  const [state, setState] = useState({ cur: Math.min(initial, count - 1), acc: 0, dragging: false, moved: 0 });
  const live = useRef(state);
  live.current = state;
  const isBlocked = useRef(blocked);
  isBlocked.current = blocked;
  const timers = useRef({});

  const put = useCallback(next => { live.current = { ...live.current, ...next }; setState(live.current); }, []);

  const go = useCallback((index, focus = false) => {
    const cur = Math.max(0, Math.min(count - 1, index));
    clearTimeout(timers.current.step);
    if (cur === live.current.cur) { put({ acc: 0, dragging: false }); return; }
    const target = stageRef.current?.children[cur];
    if (target) target.scrollTop = 0;
    put({ cur, acc: 0, dragging: false, moved: live.current.moved + (focus ? 1 : 0) });
    timers.current.snapAt = performance.now();
    timers.current.locked = true;
  }, [count, put, stageRef]);

  // Buttons and keys: fill the segment quickly, then move.
  const step = useCallback(dir => {
    const to = live.current.cur + dir;
    if (to < 0 || to >= count) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { go(to, true); return; }
    put({ acc: dir, dragging: false });
    clearTimeout(timers.current.step);
    timers.current.step = setTimeout(() => go(to, true), 140);
  }, [count, go, put]);

  useEffect(() => { if (live.current.cur > count - 1) go(count - 1); }, [count, go]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const t = timers.current;
    const screen = () => stage.children[live.current.cur];
    const clamp = a => {
      if (a > 0 && live.current.cur >= count - 1) return 0;
      if (a < 0 && live.current.cur <= 0) return 0;
      return Math.max(-1, Math.min(1, a));
    };
    const release = () => put({ acc: 0, dragging: false });

    const wheel = e => {
      if (e.ctrlKey || isBlocked.current || e.target.closest?.('[role="dialog"], textarea, select')) return;
      const now = performance.now();
      let dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
      if (!dy) return;
      if (canScroll(screen(), Math.sign(dy))) { t.scrolledAt = now; return; }
      e.preventDefault();
      // Momentum left over from a snap, or from scrolling inside a section.
      if (t.locked) {
        if (now - t.snapAt < 520 || now - t.lastWheel < 90) { t.lastWheel = now; return; }
        t.locked = false;
      }
      if (t.scrolledAt && now - t.scrolledAt < 250) { t.scrolledAt = now; return; }
      t.lastWheel = now;
      dy = Math.max(-WHEEL_CAP, Math.min(WHEEL_CAP, dy));
      const acc = clamp(live.current.acc + dy / WHEEL);
      clearTimeout(t.idle);
      if (Math.abs(acc) >= 1) { go(live.current.cur + Math.sign(acc)); return; }
      put({ acc, dragging: true });
      t.idle = setTimeout(release, 650);
    };

    let touch = null;
    const start = e => {
      touch = null;
      if (isBlocked.current || e.touches.length !== 1 || e.target.closest?.(FIELDS)) return;
      touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: performance.now(), mode: '' };
    };
    const move = e => {
      if (!touch || touch.mode === 'off') return;
      if (e.touches.length !== 1) { touch = null; release(); return; }
      const dy = touch.y - e.touches[0].clientY;
      const dx = touch.x - e.touches[0].clientX;
      if (!touch.mode) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        // Sideways swipes (photo strips) and scrolling inside a section are left alone.
        touch.mode = Math.abs(dx) > Math.abs(dy) || canScroll(screen(), Math.sign(dy)) ? 'off' : 'page';
        if (touch.mode === 'off') return;
      }
      if (e.cancelable) e.preventDefault();
      const acc = clamp(dy / TOUCH);
      if (Math.abs(acc) >= 1) { touch = null; go(live.current.cur + Math.sign(acc)); return; }
      put({ acc, dragging: true });
    };
    const end = () => {
      if (!touch || touch.mode !== 'page') { touch = null; return; }
      const size = Math.abs(live.current.acc);
      const fast = size / Math.max(1, performance.now() - touch.at) > 0.004;
      touch = null;
      if (size >= 0.55 || (size >= 0.25 && fast)) go(live.current.cur + Math.sign(live.current.acc));
      else release();
    };
    const cancel = () => { touch = null; release(); };

    const key = e => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isBlocked.current) return;
      const el = e.target;
      // Keys typed in a popup that sits outside this view are not ours.
      if (el !== document.body && !rootRef.current?.contains(el)) return;
      if (el.closest?.(FIELDS) || rootRef.current?.querySelector('.cx-lightbox')) return;
      const k = e.key;
      if (el.matches?.('input[type="radio"]') && k.startsWith('Arrow')) return;
      if (k === ' ' && el.matches?.('button, a, summary, input')) return;
      const dir = k === 'PageDown' || k === 'ArrowDown' || (k === ' ' && !e.shiftKey) ? 1
        : k === 'PageUp' || k === 'ArrowUp' || (k === ' ' && e.shiftKey) ? -1 : 0;
      if (dir) {
        if (canScroll(screen(), dir)) { e.preventDefault(); screen().scrollBy({ top: dir * screen().clientHeight * 0.8 }); return; }
        e.preventDefault(); step(dir);
      } else if (k === 'Home') { e.preventDefault(); go(0, true); }
      else if (k === 'End') { e.preventDefault(); go(count - 1, true); }
    };

    stage.addEventListener('wheel', wheel, { passive: false });
    stage.addEventListener('touchstart', start, { passive: true });
    stage.addEventListener('touchmove', move, { passive: false });
    stage.addEventListener('touchend', end);
    stage.addEventListener('touchcancel', cancel);
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(t.idle);
      stage.removeEventListener('wheel', wheel);
      stage.removeEventListener('touchstart', start);
      stage.removeEventListener('touchmove', move);
      stage.removeEventListener('touchend', end);
      stage.removeEventListener('touchcancel', cancel);
      document.removeEventListener('keydown', key);
    };
  }, [count, go, step, put, rootRef, stageRef]);

  useEffect(() => () => clearTimeout(timers.current.step), []);

  return { ...state, go, step };
}
