import { useEffect, useState } from 'react';
import { safeNext, supabase } from '../lib/supabase';

/** Lands here after a magic link or OAuth. supabase-js (PKCE) exchanges ?code= for a session automatically. */
export default function AuthCallback() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const next = safeNext(params.get('next'));
    const providerError = params.get('error_description') ?? new URLSearchParams(location.hash.slice(1)).get('error_description');
    if (providerError) return setError(providerError);
    if (!supabase) return setError('The backend is not configured.');

    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      location.replace(next);
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) go();
    });
    supabase.auth.getSession().then(({ data: d }) => d.session && go());
    const timeout = setTimeout(() => !done && setError('This sign-in link is invalid or has expired.'), 10000);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, []);

  return error ? (
    <div className="card p-6 text-center">
      <p className="mb-2 font-semibold text-white">Sign-in failed</p>
      <p className="mb-5 text-sm text-neutral-400">{error}</p>
      <a href="/login" className="btn btn-primary">
        Try again
      </a>
    </div>
  ) : (
    <div className="flex flex-col items-center gap-4 py-10 text-sm text-neutral-400">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink-600 border-t-primary" />
      Signing you in…
    </div>
  );
}
