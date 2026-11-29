'use client';
import { useEffect, useState } from 'react';
import ScrollerWithArrows from './ScrollerWithArrows';
import { authedFetch } from '../../lib/aiFetch';

// Shared forecast fetch, used by the weather ribbon.
export function useCompanyForecast() {
  const [forecast, setForecast] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    authedFetch('/api/weather/forecast')
      .then(res => res.json())
      .then(data => {
        if (!mounted) return;
        if (data.error) setError(data.error);
        else setForecast(data);
      })
      .catch(err => mounted && setError(err.message))
      .finally(() => mounted && setLoading(false));
    return () => { mounted = false; };
  }, []);

  return { forecast, error, loading };
}

function dayLetter(ms, index) {
  if (index === 0) return 'Today';
  return new Date(ms).toLocaleDateString('en-US', { weekday: 'short' });
}

function hourLabel(ms) {
  return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric' }).replace(' ', '').toUpperCase();
}

// OpenWeatherMap's icons (clouds especially) are drawn mostly white,
// which disappears against a light page background in light mode — a
// neutral gray circle behind the icon gives it contrast against either
// theme, rather than needing to detect and branch on which one is
// active.
function ConditionIcon({ icon, alt, size = 36 }) {
  if (!icon) return null;
  return (
    <span style={{ display: 'inline-block', borderRadius: '50%', background: 'rgba(128,128,128,0.16)' }}>
      <img src={`https://openweathermap.org/img/wn/${icon}@2x.png`} alt={alt || ''} width={size} height={size} style={{ display: 'block', margin: '0 auto' }} />
    </span>
  );
}

// Rough day-part buckets, checked against the browser's local time zone.
const DAY_PARTS = [
  { label: 'Overnight', startHour: 0, endHour: 5 },
  { label: 'Morning', startHour: 6, endHour: 11 },
  { label: 'Afternoon', startHour: 12, endHour: 17 },
  { label: 'Evening', startHour: 18, endHour: 23 },
];
const RAIN_THRESHOLD_PCT = 30;

function isSameLocalDay(ms, otherMs) {
  const a = new Date(ms), b = new Date(otherMs);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// The hourly timeline only covers ~48 hours out (an OpenWeatherMap
// limit), so this can only say *when* rain is coming for today and
// tomorrow. Returns the EARLIEST at-risk block — "rain starts this
// afternoon" is what actually matters for deciding whether a crew is
// safe outdoors in the morning.
function earliestRainWindow(dayAt, hourly) {
  const hoursForDay = hourly.filter(h => isSameLocalDay(h.at, dayAt));
  if (hoursForDay.length === 0) return null;
  for (const part of DAY_PARTS) {
    const maxPop = hoursForDay.reduce((max, h) => {
      const hour = new Date(h.at).getHours();
      return (hour >= part.startHour && hour <= part.endHour) ? Math.max(max, h.pop) : max;
    }, 0);
    if (maxPop >= RAIN_THRESHOLD_PCT) return { hasRain: true, label: part.label, pop: maxPop };
  }
  return { hasRain: false };
}

// A compact, borderless strip under the dashboard header. Three views —
// Right Now, Hourly, Weekly — behind the same bordered segmented control
// used elsewhere in the app (Financials' Change Orders/Work Orders/etc.
// sub-nav), rather than a single combined view with an ad-hoc expand
// button.
export function WeatherRibbon({ forecast, loading, error }) {
  const [view, setView] = useState('now');
  const c = forecast?.current;
  const days = (forecast?.daily || []).slice(0, 7);
  const hourly = forecast?.hourly || [];

  if (loading) return <div className="dash-section weather-ribbon"><div className="empty-state">Loading weather…</div></div>;
  if (error) return <div className="dash-section weather-ribbon"><div className="empty-state">{error}</div></div>;
  if (!c) return null;

  return (
    <div className="dash-section weather-ribbon">
      <div className="tab-sections-pills" style={{ marginBottom: 14 }}>
        <button type="button" className={`tab-section-btn ${view === 'now' ? 'active' : ''}`} onClick={() => setView('now')}>Right Now</button>
        <button type="button" className={`tab-section-btn ${view === 'hourly' ? 'active' : ''}`} onClick={() => setView('hourly')}>Hourly</button>
        <button type="button" className={`tab-section-btn ${view === 'weekly' ? 'active' : ''}`} onClick={() => setView('weekly')}>Weekly</button>
      </div>

      {view === 'now' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ConditionIcon icon={c.icon} alt={c.description} size={40} />
          <div>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--heading)', lineHeight: 1 }}>{c.tempF}°F</div>
            <div style={{ fontSize: 10.5, color: 'var(--ink-soft)', textTransform: 'capitalize' }}>
              {c.description} · Wind {c.windMph} mph{c.humidity != null ? ` · Humidity ${c.humidity}%` : ''}
            </div>
            {forecast?.locationName && (
              <div style={{ fontSize: 10, color: 'var(--ink-soft)', marginTop: 1 }}>📍 {forecast.locationName}</div>
            )}
          </div>
        </div>
      )}

      {view === 'hourly' && (
        hourly.length > 0 ? (
          <div style={{ height: 90 }}>
            <ScrollerWithArrows ariaLabel="hours" gap={0}>
              {hourly.slice(0, 24).map((h, i) => (
                <div
                  key={i}
                  style={{
                    flexShrink: 0, width: 68, textAlign: 'center', padding: '4px 4px',
                    borderRight: i < 23 ? '1px solid var(--line)' : 'none',
                    scrollSnapAlign: 'start',
                  }}
                >
                  <div style={{ fontSize: 9.5, color: 'var(--ink-soft)', marginBottom: 4 }}>{hourLabel(h.at)}</div>
                  <ConditionIcon icon={h.icon} alt={h.condition} size={26} />
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--heading)', marginTop: 2 }}>{h.tempF}°</div>
                  <div style={{ fontSize: 9, color: '#4a90c4', marginTop: 2 }}>💧{h.pop}%</div>
                </div>
              ))}
            </ScrollerWithArrows>
          </div>
        ) : <div className="empty-state">No hourly data available.</div>
      )}

      {view === 'weekly' && (
        // Matches the Hourly view's height (90px) exactly, rather than its
        // own slightly taller value, so switching between the two tabs
        // doesn't shift the ribbon's height.
        <div style={{ height: 90 }}>
          <ScrollerWithArrows ariaLabel="days">
            {days.map((d, i) => {
              const rain = earliestRainWindow(d.at, hourly);
              return (
                <div key={i} style={{ flexShrink: 0, width: 92, textAlign: 'center', scrollSnapAlign: 'start' }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 2 }}>{dayLetter(d.at, i)}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'center' }}>
                    <ConditionIcon icon={d.icon} alt={d.condition} size={34} />
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--heading)', lineHeight: 1.25 }}>{d.maxF}°</div>
                      <div style={{ fontSize: 13, color: 'var(--ink-soft)', lineHeight: 1.25 }}>{d.minF}°</div>
                    </div>
                  </div>
                  {rain?.hasRain && <div style={{ fontSize: 9.5, color: '#4a90c4', marginTop: 2 }}>💧 {rain.label} {rain.pop}%</div>}
                </div>
              );
            })}
          </ScrollerWithArrows>
        </div>
      )}
    </div>
  );
}
