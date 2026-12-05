import { pushCaller } from '../../../../lib/pushCaller';
import { pushConfig, sendToDevices } from '../../../../lib/pushSend';

// Sends a test to the caller's own devices only.
export async function POST(request) {
  const caller = await pushCaller(request);
  if (caller.error) return Response.json({ error: caller.error }, { status: caller.status });
  if (!pushConfig()) return Response.json({ error: 'The VAPID keys are not set on the server.' }, { status: 500 });
  const { data, error } = await caller.admin.from('push_subscriptions').select('*').eq('user_id', caller.user.id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const result = await sendToDevices(caller.admin, data, {
    title: 'McLoud Construction',
    body: 'Test notification. This device is set up.',
    url: caller.audience === 'sub' ? '/sub-portal/notifications' : '/notifications',
    tag: 'push-test',
  });
  if (!result.sent) return Response.json({ error: 'The test did not send. Turn notifications off and on again.' }, { status: 502 });
  return Response.json(result);
}
