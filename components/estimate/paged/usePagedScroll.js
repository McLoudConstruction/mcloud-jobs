'use client';
// Moving between sections, which sit side by side. A wheel, trackpad or finger
// slides the pages sideways and fills the progress bar with them. One ordinary
// scroll carries on to the next section; only a slight nudge springs back. A
// section that is taller than the screen scrolls first.
import { useCallback, useEffect, useRef, useState } from 'react';

const WHEEL = 260;     // wheel distance that fills a segment
const FULL = 0.55;     // this far in, the move finishes at once
const ENOUGH = 0.15;   // this far when the wheel stops, it finishes too
const PAUSE = 140;     // how long a quiet wheel counts as stopped
const LOCK = 380;      // after a move, leftover momentum is ignored this long
const WHEEL_CAP = 160; // one event can never skip a section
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
  const step = useCallback((dir, focus = true) => {
    const to = live.current.cur + dir;
    if (to < 0 || to >= count) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { go(to, focus); return; }
    put({ acc: dir, dragging: false });
    clearTimeout(timers.current.step);
    timers.current.step = setTimeout(() => go(to, focus), 140);
  }, [count, go, put]);

  useEffect(() => { if (live.current.cur > count - 1) go(count - 1); }, [count, go]);

  useEffect(() => {
    const stage = stageRef.current;
    const root = rootRef.current;
    if (!stage || !root) return undefined;
    const t = timers.current;
    const screen = () => stage.children[live.current.cur];
    const clamp = a => {
      if (a > 0 && live.current.cur >= count - 1) return 0;
      if (a < 0 && live.current.cur <= 0) return 0;
      return Math.max(-1, Math.min(1, a));
    };
    const release = () => put({ acc: 0, dragging: false });
    // Fills the rest of the segment and carries the page across.
    const finish = dir => {
      clearTimeout(t.idle);
      t.locked = true;
      t.snapAt = performance.now();
      step(dir, false);
    };
    // What the wheel left behind when it stopped.
    const settle = () => {
      const a = live.current.acc;
      if (Math.abs(a) >= ENOUGH) finish(Math.sign(a));
      else release();
    };

    const wheel = e => {
      if (e.ctrlKey || isBlocked.current || e.target.closest?.('[role="dialog"], textarea, select')) return;
      const now = performance.now();
      // Up and down on a mouse wheel and sideways on a trackpad both move the pages.
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      let d = (sideways ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
      if (!d) return;
      if (!sideways && canScroll(screen(), Math.sign(d))) { t.scrolledAt = now; return; }
      e.preventDefault();
      // Momentum left over from a snap, or from scrolling inside a section.
      if (t.locked) {
        if (now - t.snapAt < LOCK || now - t.lastWheel < 90) { t.lastWheel = now; return; }
        t.locked = false;
      }
      if (t.scrolledAt && now - t.scrolledAt < 250) { t.scrolledAt = now; return; }
      t.lastWheel = now;
      d = Math.max(-WHEEL_CAP, Math.min(WHEEL_CAP, d));
      const acc = clamp(live.current.acc + d / WHEEL);
      clearTimeout(t.idle);
      if (Math.abs(acc) >= FULL) { finish(Math.sign(acc)); return; }
      put({ acc, dragging: true });
      t.idle = setTimeout(settle, PAUSE);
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
        // Scrolling inside a section is left alone. Anything else moves the pages.
        const sideways = Math.abs(dx) > Math.abs(dy);
        touch.mode = !sideways && canScroll(screen(), Math.sign(dy)) ? 'off' : sideways ? 'x' : 'y';
        if (touch.mode === 'off') return;
      }
      if (e.cancelable) e.preventDefault();
      // The page follows the finger.
      const acc = clamp((touch.mode === 'x' ? dx : dy) / Math.max(1, stage.clientWidth));
      put({ acc, dragging: true });
    };
    const end = () => {
      if (!touch || !touch.mode || touch.mode === 'off') { touch = null; return; }
      const size = Math.abs(live.current.acc);
      const fast = (size * stage.clientWidth) / Math.max(1, performance.now() - touch.at) > 0.35;
      touch = null;
      if (size >= 0.2 || (size >= 0.05 && fast)) finish(Math.sign(live.current.acc));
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
      const across = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0;
      const dir = k === 'PageDown' || k === 'ArrowDown' || (k === ' ' && !e.shiftKey) ? 1
        : k === 'PageUp' || k === 'ArrowUp' || (k === ' ' && e.shiftKey) ? -1 : 0;
      if (across) { e.preventDefault(); step(across); }
      else if (dir) {
        if (canScroll(screen(), dir)) { e.preventDefault(); screen().scrollBy({ top: dir * screen().clientHeight * 0.8 }); return; }
        e.preventDefault(); step(dir);
      } else if (k === 'Home') { e.preventDefault(); go(0, true); }
      else if (k === 'End') { e.preventDefault(); go(count - 1, true); }
    };

    root.addEventListener('wheel', wheel, { passive: false });
    root.addEventListener('touchstart', start, { passive: true });
    root.addEventListener('touchmove', move, { passive: false });
    root.addEventListener('touchend', end);
    root.addEventListener('touchcancel', cancel);
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(t.idle);
      root.removeEventListener('wheel', wheel);
      root.removeEventListener('touchstart', start);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', end);
      root.removeEventListener('touchcancel', cancel);
      document.removeEventListener('keydown', key);
    };
  }, [count, go, step, put, rootRef, stageRef]);

  useEffect(() => () => clearTimeout(timers.current.step), []);

  return { ...state, go, step };
}
