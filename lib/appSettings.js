// The one way screens read company settings. Staff get every column. Customers,
// subcontractors and client documents get only what their screens show
// (migration 192). Falls back to the table while 192 has not been run.
export async function readAppSettings(client) {
  const { data, error } = await client.rpc('app_settings_for_viewer');
  if (!error && data) return { data, error: null };
  return client.from('app_settings').select('*').eq('id', 1).maybeSingle();
}
