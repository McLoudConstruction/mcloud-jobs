import { pushCaller } from '../../../lib/pushCaller';
import { readSubscription } from '../../../lib/pushRules';

// Save this device for the signed in login. A device belongs to whoever turned
// it on last.
export async function POST(request) {
  const caller = await pushCaller(request);
  if (caller.error) return Response.json({ error: caller.error }, { status: caller.status });
  const body = await request.json().catch(() => null);
  const device = readSubscription(body?.subscription);
  if (!device) return Response.json({ error: 'This browser sent a subscription that could not be used.' }, { status: 400 });
  const { error } = await caller.admin.from('push_subscriptions').upsert(
    { ...device, user_id: caller.user.id, email: caller.email, audience: caller.audience, updated_at: new Date().toISOString() },
    { onConflict: 'endpoint' },
  );
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ saved: true });
}

export async function DELETE(request) {
  const caller = await pushCaller(request);
  if (caller.error) return Response.json({ error: caller.error }, { status: caller.status });
  const body = await request.json().catch(() => null);
  if (!body?.endpoint) return Response.json({ error: 'Missing endpoint.' }, { status: 400 });
  const { error } = await caller.admin.from('push_subscriptions').delete().eq('endpoint', body.endpoint).eq('user_id', caller.user.id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ removed: true });
}
