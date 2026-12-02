import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { relyingParty, serviceClient, takeChallenge } from '../../../../../../lib/webauthnServer';

// On success the browser gets a one-time token to finish signing in
// (supabase.auth.verifyOtp), so the normal Supabase session is what it ends with.
const FAIL = () => Response.json({ error: 'That did not go through. Email yourself a sign-in link instead.' }, { status: 400 });

export async function POST(request) {
  const rp = relyingParty(request);
  if (!rp) return FAIL();
  const saved = await takeChallenge(request, 'authenticate');
  if (!saved) return FAIL();
  try {
    const body = await request.json();
    const db = serviceClient();
    const { data: cred } = await db.from('portal_webauthn_credentials').select('*').eq('credential_id', body.id).maybeSingle();
    if (!cred) return FAIL();
    const result = await verifyAuthenticationResponse({
      response: body, expectedChallenge: saved.challenge, expectedOrigin: rp.origin, expectedRPID: rp.rpID, requireUserVerification: false,
      credential: { id: cred.credential_id, publicKey: isoBase64URL.toBuffer(cred.public_key), counter: cred.sign_count, transports: cred.transports || undefined },
    });
    if (!result.verified) return FAIL();
    await db.from('portal_webauthn_credentials').update({ sign_count: result.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq('id', cred.id);
    const { data: u } = await db.auth.admin.getUserById(cred.user_id);
    if (!u?.user?.email) return FAIL();
    const { data: link, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: u.user.email });
    if (error) return FAIL();
    return Response.json({ tokenHash: link.properties.hashed_token });
  } catch {
    return FAIL();
  }
}
