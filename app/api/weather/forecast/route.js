import { NextResponse } from 'next/server';
import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { getForecastForCompany, getForecastForJob, WeatherConfigError } from '../../../../lib/integrations/weatherClient';
import { blockNonStaff } from '../../../../lib/staffGuard';

// Any signed-in staff member can view weather — same reasoning as the
// existing /api/weather route: it's not sensitive data, it just requires
// an owner to have saved an OpenWeatherMap API key first.
export async function GET(request) {
  const blocked = await blockNonStaff(request);
  if (blocked) return blocked;
  const url = new URL(request.url);
  const jobId = url.searchParams.get('jobId');
  const debug = url.searchParams.get('debug') === '1';
  const force = url.searchParams.get('force') === '1' || debug; // debug always bypasses cache — a cached payload has no debug log attached

  try {
    if (jobId) {
      const admin = getAdminClient();
      const { data: job, error } = await admin
        .from('jobs')
        .select('id, project_street, project_city, project_state, project_zip, site_lat, site_lng')
        .eq('id', jobId)
        .single();
      if (error || !job) return NextResponse.json({ error: 'Job not found.' }, { status: 404 });

      const forecast = await getForecastForJob(job, force, debug);
      if (!forecast) return NextResponse.json({ error: 'This job has no site address to look up weather for yet.' }, { status: 400 });
      return NextResponse.json(forecast);
    }

    const forecast = await getForecastForCompany(force, debug);
    return NextResponse.json(forecast);
  } catch (err) {
    if (err instanceof WeatherConfigError) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json({ error: err.message }, { status: 502 });
  }
}
