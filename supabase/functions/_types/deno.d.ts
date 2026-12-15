// Type-checking shim so `tsc -p supabase/functions` works under Node without Deno installed.
// At runtime the real Deno globals are used. Folders starting with "_" are not deployed as functions.
declare namespace Deno {
  const env: { get(key: string): string | undefined };
  function serve(handler: (req: Request) => Response | Promise<Response>): unknown;
}
