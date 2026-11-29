// Who may trigger a scheduled job. Vercel Cron sends
// "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set in the
// project, so once it is set nothing else is accepted. The x-vercel-cron
// header alone can be typed by anyone, so it only counts while no secret is
// configured (which keeps the schedule running until the secret is added).
export function isAllowedCron(headers, secret) {
  const auth = headers.get('authorization') || '';
  if (secret) return auth === `Bearer ${secret}`;
  return headers.get('x-vercel-cron') === '1';
}
