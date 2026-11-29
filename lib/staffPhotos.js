'use client';
// Signed links for staff photos (private bucket), cached for the session.
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

const cache = new Map();

export async function staffPhotoUrl(path) {
  if (!path) return null;
  const hit = cache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data } = await supabase.storage.from('staff-photos').createSignedUrl(path, 3600);
  const url = data?.signedUrl || null;
  if (url) cache.set(path, { url, until: Date.now() + 50 * 60 * 1000 });
  return url;
}

export function useStaffPhoto(path) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    staffPhotoUrl(path).then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [path]);
  return url;
}
