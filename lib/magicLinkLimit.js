// Anyone can ask for a sign in link, so each address gets only a few an hour.
// Counted from the communications log. If the log cannot be read the request
// goes through, so a logging problem never locks a customer out.
export const LINKS_PER_HOUR = 5;

export async function tooManyLinks(client, email, { now = Date.now(), category = 'portal_magic_link' } = {}) {
  const pattern = String(email).trim().replace(/[\\%_]/g, '\\$&');
  const { count, error } = await client
    .from('communications_log')
    .select('id', { count: 'exact', head: true })
    .eq('category', category)
    .ilike('to_email', pattern)
    .gte('sent_at', new Date(now - 60 * 60 * 1000).toISOString());
  return !error && (count || 0) >= LINKS_PER_HOUR;
}
