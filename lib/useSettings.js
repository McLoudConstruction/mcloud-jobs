'use client';
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from './supabaseClient';
import { readAppSettings } from './appSettings';

const DEFAULTS = {
  logo_url: null,
  watermark_logo_url: null,
  brand_color: '#9b773d',
  dashboard_widgets: {},
  proposal_followup_count: 3,
  proposal_followup_interval_days: 4,
};

// Any widget key not explicitly set to false is shown.
export function widgetEnabled(settings, key) {
  const widgets = settings.dashboard_widgets || {};
  return widgets[key] !== false;
}

const SettingsContext = createContext({ settings: DEFAULTS, loading: true, refresh: () => {} });

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await readAppSettings(supabase);
    // Postgres returns unset columns as null, and null still wins over a
    // spread default (only undefined is skipped) — so an app_settings row
    // that's never had a field explicitly saved silently clobbers its
    // DEFAULTS value instead of falling through to it. Strip nulls first so
    // an unset column actually uses the default.
    const cleanedData = Object.fromEntries(Object.entries(data || {}).filter(([, v]) => v !== null));
    const merged = { ...DEFAULTS, ...cleanedData };
    setSettings(merged);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    // Exactly one subscription for the whole app, no matter how many
    // components consume settings.
    const channel = supabase
      .channel('app-settings-singleton')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [load]);

  return (
    <SettingsContext.Provider value={{ settings, loading, refresh: load }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
