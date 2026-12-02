import { generateRegistrationOptions } from '@simplewebauthn/server';
import { RP_NAME, relyingParty, userFromBearer, serviceClient, saveChallenge, challengeCookie } from '../../../../../../lib/webauthnServer';

export async function POST(request) {
  const user = await userFromBearer(request);
  const rp = relyingParty(request);
  if (!user || !rp) return Response.json({ error: 'Not signed in.' }, { status: 401 });
  const { data: existing } = await serviceClient().from('portal_webauthn_credentials').select('credential_id, transports').eq('user_id', user.id);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME, rpID: rp.rpID, userName: user.email, userDisplayName: user.email,
    userID: new TextEncoder().encode(user.id), attestationType: 'none',
    excludeCredentials: (existing || []).map(c => ({ id: c.credential_id, transports: c.transports || undefined })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  });
  const id = await saveChallenge({ challenge: options.challenge, userId: user.id, kind: 'register' });
  return new Response(JSON.stringify(options), { headers: { 'Content-Type': 'application/json', 'Set-Cookie': challengeCookie(id) } });
}
