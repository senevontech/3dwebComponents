import { useEffect, useState, type FormEvent } from 'react';
import { backendConfigured, safeNext, supabase } from '../lib/supabase';

type Provider = 'github' | 'google';

export default function LoginForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [next, setNext] = useState('/account');

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(location.search).get('next')));
    // Already signed in? Go straight on.
    supabase?.auth.getSession().then(({ data }) => {
      if (data.session) location.replace(safeNext(new URLSearchParams(location.search).get('next')));
    });
  }, []);

  const callback = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function magicLink(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setState('sending');
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback() } });
    if (error) {
      setState('error');
      setMessage(error.message);
    } else {
      setState('sent');
    }
  }

  async function oauth(provider: Provider) {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: callback() } });
    if (error) {
      setState('error');
      setMessage(error.message);
    }
  }

  if (!backendConfigured) {
    return (
      <div className="card p-6 text-sm text-neutral-300">
        <p className="mb-2 font-semibold text-white">Sign-in isn’t configured yet</p>
        <p>
          Set <code>PUBLIC_SUPABASE_URL</code> and <code>PUBLIC_SUPABASE_ANON_KEY</code> in <code>.env</code> (locally) or in the
          Render environment, then rebuild.
        </p>
      </div>
    );
  }

  if (state === 'sent') {
    return (
      <div className="card p-6 text-center">
        <p className="mb-2 text-lg font-semibold text-white">Check your inbox</p>
        <p className="text-sm text-neutral-400">
          We sent a sign-in link to <span className="text-white">{email}</span>. Open it on this device.
        </p>
        <button type="button" className="mt-5 text-sm text-primary hover:underline" onClick={() => setState('idle')}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="card space-y-5 p-6">
      <div className="grid gap-3">
        <button type="button" className="btn btn-ghost w-full" onClick={() => oauth('github')}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.3 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" />
          </svg>
          Continue with GitHub
        </button>
        <button type="button" className="btn btn-ghost w-full" onClick={() => oauth('google')}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
            <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
          </svg>
          Continue with Google
        </button>
      </div>

      <div className="flex items-center gap-3 text-xs text-neutral-500">
        <span className="h-px flex-1 bg-ink-700" /> or with email <span className="h-px flex-1 bg-ink-700" />
      </div>

      <form onSubmit={magicLink} className="space-y-3">
        <label htmlFor="email" className="sr-only">
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border border-ink-700 bg-ink-850 px-4 py-2.5 text-sm text-white placeholder:text-neutral-500"
        />
        <button type="submit" className="btn btn-primary w-full" disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
        </button>
      </form>

      {state === 'error' && (
        <p role="alert" className="text-sm text-red-400">
          {message}
        </p>
      )}
    </div>
  );
}
