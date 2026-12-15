// POST { name }  (user JWT) → { token, id, token_prefix }
// The plaintext token is returned exactly once; only its sha256 is stored. Listing and revoking use RLS directly.
import { HttpError, json, readJson, serve } from '../_shared/http.ts';
import { adminClient, requireCaller } from '../_shared/supabase.ts';
import { generateApiToken, sha256Hex } from '../_shared/crypto.ts';

const MAX_ACTIVE_TOKENS = 10;

serve(['POST'], async (req) => {
  const user = await requireCaller(req);
  const { name } = await readJson<{ name?: string }>(req);
  const label = (name ?? '').trim().slice(0, 60) || 'CLI';
  const db = adminClient();

  const { count } = await db
    .from('api_tokens')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .is('revoked_at', null);
  if ((count ?? 0) >= MAX_ACTIVE_TOKENS) throw new HttpError(409, `You can have at most ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.`);

  const token = generateApiToken();
  const { data, error } = await db
    .from('api_tokens')
    .insert({ user_id: user.id, name: label, token_prefix: token.slice(0, 12), token_hash: await sha256Hex(token) })
    .select('id, token_prefix')
    .single();
  if (error) throw error;

  return json(req, { token, id: data.id, token_prefix: data.token_prefix }, 201);
});
