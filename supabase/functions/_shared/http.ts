// Request/response helpers shared by every function.

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const allowedOrigins = () =>
  (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:4321')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** CORS for browser calls from our own site only. The CLI sends no Origin and isn't affected. */
export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  const allowed = allowedOrigins();
  return {
    'Access-Control-Allow-Origin': origin && allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/** Wraps a handler with CORS preflight, method check and uniform error responses. */
export function serve(methods: string[], handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
    if (!methods.includes(req.method)) return json(req, { error: 'Method not allowed' }, 405);
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof HttpError) return json(req, { error: e.message, ...e.extra }, e.status);
      console.error(e);
      return json(req, { error: 'Internal error' }, 500);
    }
  });
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

export function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret ${name}`);
  return v;
}

export const siteUrl = () => (Deno.env.get('SITE_URL') ?? 'http://localhost:4321').replace(/\/$/, '');
