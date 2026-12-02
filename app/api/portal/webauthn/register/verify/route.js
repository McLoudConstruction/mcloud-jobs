import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { relyingParty, userFromBearer, serviceClient, takeChallenge, deviceName } from '../../../../../../lib/webauthnServer';

export async function POST(request) {
  const user = await userFromBearer(request);
  const rp = relyingParty(request);
  if (!user || !rp) return Response.json({ error: 'Not signed in.' }, { status: 401 });
  const saved = await takeChallenge(request, 'register');
  if (!saved || saved.user_id !== user.id) return Response.json({ error: 'That took too long. Please try again.' }, { status: 400 });
  try {
    const body = await request.json();
    const result = await verifyRegistrationResponse({ response: body, expectedChallenge: saved.challenge, expectedOrigin: rp.origin, expectedRPID: rp.rpID, requireUserVerification: false });
    if (!result.verified) return Response.json({ error: 'That did not go through.' }, { status: 400 });
    const { credential, credentialBackedUp } = result.registrationInfo;
    const { error } = await serviceClient().from('portal_webauthn_credentials').insert({
      user_id: user.id, credential_id: credential.id, public_key: isoBase64URL.fromBuffer(credential.publicKey), sign_count: credential.counter,
      transports: body.response?.transports || credential.transports || null, device_name: deviceName(request.headers.get('user-agent') || ''), backed_up: !!credentialBackedUp,
    });
    if (error) throw error;
    return Response.json({ verified: true });
  } catch (err) {
    return Response.json({ error: 'That did not go through.' }, { status: 400 });
  }
}
