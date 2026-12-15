import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { HttpError, env } from './http.ts';
import { isApiToken, sha256Hex } from './crypto.ts';

let admin: SupabaseClient | undefined;

/**
 * Server key, in order of preference:
 *  1. SUPABASE_SECRET_KEYS — JSON map injected by the platform on projects using the new sb_secret_ keys
 *  2. SUPABASE_SERVICE_ROLE_KEY — legacy JWT key, injected by the platform while legacy keys are enabled
 *  3. FW3D_SECRET_KEY — manual fallback via `supabase secrets set` (the SUPABASE_ prefix is reserved)
 */
function serverKey(): string {
  const map = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (map) {
    try {
      const keys = JSON.parse(map) as Record<string, string>;
      const key = keys.default ?? Object.values(keys)[0];
      if (key) return key;
    } catch {
      /* fall through */
    }
  }
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('FW3D_SECRET_KEY');
  if (!key) throw new Error('No server key: set FW3D_SECRET_KEY with `supabase secrets set`');
  return key;
}

/** Admin client: bypasses RLS. Only ever used server-side. */
export function adminClient(): SupabaseClient {
  admin ??= createClient(env('SUPABASE_URL'), serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

export interface Caller {
  id: string;
  email?: string;
  via: 'jwt' | 'api_token';
}

/** Resolves the caller from `Authorization: Bearer <Supabase JWT | fw3d_ API token>`. */
export async function getCaller(req: Request): Promise<Caller | null> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const db = adminClient();

  if (isApiToken(token)) {
    const { data } = await db
      .from('api_tokens')
      .select('id, user_id')
      .eq('token_hash', await sha256Hex(token))
      .is('revoked_at', null)
      .maybeSingle();
    if (!data) return null;
    // Fire-and-forget: last-used timestamp for the account page
    db.from('api_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', data.id).then(() => {});
    return { id: data.user_id, via: 'api_token' };
  }

  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? undefined, via: 'jwt' };
}

export async function requireCaller(req: Request, opts: { allowApiToken?: boolean } = {}): Promise<Caller> {
  const caller = await getCaller(req);
  if (!caller) throw new HttpError(401, 'Sign in required', { login_url: '/login' });
  if (caller.via === 'api_token' && !opts.allowApiToken) throw new HttpError(403, 'API tokens cannot be used here');
  return caller;
}

/** Mirrors the access rules in docs/04-payments-razorpay.md (implemented in SQL: public.has_pro). */
export async function hasPro(userId: string): Promise<boolean> {
  const { data, error } = await adminClient().rpc('has_pro', { uid: userId });
  if (error) throw error;
  return data === true;
}

export async function requirePro(userId: string) {
  if (!(await hasPro(userId))) throw new HttpError(402, 'An active Pro subscription is required', { upgrade_url: '/pricing' });
}

/** Per-user daily cap on Pro downloads, to deter scraping. */
export async function enforceDownloadLimit(userId: string) {
  const limit = Number(Deno.env.get('DOWNLOAD_DAILY_LIMIT') ?? 100);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error } = await adminClient()
    .from('downloads')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since);
  if (error) throw error;
  if ((count ?? 0) >= limit) throw new HttpError(429, `Daily download limit reached (${limit}). Try again tomorrow or contact support.`);
}

export async function getPublishedItem(slug: string) {
  const { data, error } = await adminClient()
    .from('items')
    .select('id, slug, title, tier, version, manifest_path, bundle_path')
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, `Item "${slug}" not found`);
  return data as { id: string; slug: string; title: string; tier: 'free' | 'pro'; version: string; manifest_path: string; bundle_path: string };
}
