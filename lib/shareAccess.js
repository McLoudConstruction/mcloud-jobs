// Resolves a share token for the public routes. Server only.
export async function readShareLink(admin, token, kinds) {
  if (!token || token.length < 20) return null;
  const { data: link } = await admin.from('share_links').select('*').eq('token', token).maybeSingle();
  if (!link || link.revoked_at || new Date(link.expires_at) < new Date() || !kinds.includes(link.kind)) return null;
  return link;
}
