import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { relyingParty, saveChallenge, challengeCookie } from '../../../../../../lib/webauthnServer';

// No email is asked or checked here, so this can never reveal who has a passkey.
export async function POST(request) {
  const rp = relyingParty(request);
  if (!rp) return Response.json({ error: 'Not available.' }, { status: 400 });
  const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: 'preferred' });
  const id = await saveChallenge({ challenge: options.challenge, kind: 'authenticate' });
  return new Response(JSON.stringify(options), { headers: { 'Content-Type': 'application/json', 'Set-Cookie': challengeCookie(id) } });
}
