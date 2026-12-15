import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.PUBLIC_SUPABASE_URL;
const anonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;

/** False until PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY are set: the UI then shows a notice instead of failing. */
export const backendConfigured = Boolean(url && anonKey);

/** Browser client (anon key + user session). All data access is constrained by RLS. */
export const supabase: SupabaseClient | null = backendConfigured
  ? createClient(url!, anonKey!, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export class FunctionError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Calls an Edge Function with the current user's JWT. Throws FunctionError with the server's message. */
export async function callFunction<T>(
  name: string,
  opts: { method?: 'GET' | 'POST'; body?: unknown; query?: Record<string, string> } = {},
): Promise<T> {
  if (!supabase) throw new FunctionError(503, 'The backend is not configured yet.');
  const { data } = await supabase.auth.getSession();
  const qs = opts.query ? `?${new URLSearchParams(opts.query)}` : '';
  // Publishable keys (sb_publishable_…) are not JWTs: send them only as `apikey`, and the user JWT (if any) as Bearer.
  const headers: Record<string, string> = { apikey: anonKey!, 'Content-Type': 'application/json' };
  if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;
  const res = await fetch(`${url}/functions/v1/${name}${qs}`, {
    method: opts.method ?? 'POST',
    headers,
    body: opts.method === 'GET' ? undefined : JSON.stringify(opts.body ?? {}),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new FunctionError(res.status, String(payload.error ?? `Request failed (${res.status})`), payload);
  return payload as T;
}

/** Only allow same-site relative redirects (prevents open redirects via ?next=). */
export const safeNext = (value: string | null | undefined, fallback = '/account') =>
  value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : fallback;
