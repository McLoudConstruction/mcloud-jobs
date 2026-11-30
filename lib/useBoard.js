'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadBoard } from './jobBoardData';
import { buildRows } from './jobBoard';
import { isoDay } from './estimateModel';

export const todayHere = () => isoDay(new Date(), 'America/Chicago');

// The board for every job, or one job. data is null while loading.
export function useBoard(session, jobId) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);

  useEffect(() => {
    if (!session) return;
    let live = true;
    setError('');
    loadBoard({ jobId })
      .then(result => { if (live) setData(result); })
      .catch(err => { if (live) setError(err.message || 'Could not load.'); });
    return () => { live = false; };
  }, [session, jobId, tick]);

  const today = todayHere();
  const rows = useMemo(() => (data ? buildRows(data, { today }) : null), [data, today]);
  return { data, rows, error, reload, today };
}
