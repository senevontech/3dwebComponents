import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { backendConfigured, callFunction, supabase } from '../lib/supabase';
import { invalidatePro, loginHref, usePro, useSession } from '../lib/auth';

interface Subscription {
  razorpay_subscription_id: string;
  status: string;
  current_end: string | null;
  cancel_at_cycle_end: boolean;
  raw: { short_url?: string } | null;
}
interface Payment {
  razorpay_payment_id: string;
  amount: number;
  currency: string;
  status: string;
  created_at: string;
}
interface Token {
  id: string;
  name: string;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}
interface Download {
  created_at: string;
  channel: string;
  item: { slug: string; title: string } | null;
}

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fmtMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amount / 100);

function Section({ id, title, children, action }: { id: string; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-24 p-6">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// ─── Billing ─────────────────────────────────────────────────

function Billing({ pro }: { pro: boolean | undefined }) {
  const [sub, setSub] = useState<Subscription | null | undefined>(undefined);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [s, p] = await Promise.all([
      supabase!
        .from('subscriptions')
        .select('razorpay_subscription_id, status, current_end, cancel_at_cycle_end, raw')
        .neq('status', 'created')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase!.from('payments').select('razorpay_payment_id, amount, currency, status, created_at').order('created_at', { ascending: false }).limit(24),
    ]);
    setSub((s.data as Subscription | null) ?? null);
    setPayments((p.data as Payment[] | null) ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      await callFunction('cancel-subscription');
      invalidatePro();
      setConfirming(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sub === undefined) return <Section id="billing" title="Billing"><p className="text-sm text-neutral-500">Loading…</p></Section>;

  let status: ReactNode;
  if (!sub || ['completed', 'expired'].includes(sub.status) || (sub.status === 'cancelled' && !pro)) {
    status = (
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-neutral-400">You’re on the <span className="text-white">Free</span> plan.</p>
        <a href="/pricing" className="btn btn-primary">Upgrade to Pro</a>
      </div>
    );
  } else if (sub.status === 'halted') {
    status = (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
        Your renewal payment failed after several retries, so Pro is paused.{' '}
        {sub.raw?.short_url ? <a className="underline" href={sub.raw.short_url}>Update your payment method</a> : <a className="underline" href="/pricing">Subscribe again</a>}.
      </div>
    );
  } else if (sub.cancel_at_cycle_end || sub.status === 'cancelled') {
    status = (
      <p className="text-sm text-neutral-300">
        Pro is cancelled. You keep access until <span className="text-white">{fmtDate(sub.current_end)}</span>. You won’t be charged again.
      </p>
    );
  } else {
    status = (
      <div className="space-y-4">
        {sub.status === 'pending' && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm text-mist">
            Your last renewal payment failed. Razorpay will retry automatically.
            {sub.raw?.short_url && <> You can also <a className="underline" href={sub.raw.short_url}>update your payment method</a>.</>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-neutral-300">
            <span className="badge badge-pro mr-2">Pro</span> Renews on <span className="text-white">{fmtDate(sub.current_end)}</span>
          </p>
          {!confirming ? (
            <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)}>Cancel subscription</button>
          ) : (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-neutral-400">Cancel at the end of this period?</span>
              <button type="button" className="btn btn-ghost !border-red-500/50 text-red-300" disabled={busy} onClick={cancel}>
                {busy ? 'Cancelling…' : 'Yes, cancel'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>Keep Pro</button>
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <Section id="billing" title="Billing">
      {status}
      {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      {payments.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-neutral-500">
              <tr><th className="py-2 font-medium">Date</th><th className="py-2 font-medium">Amount</th><th className="py-2 font-medium">Status</th><th className="py-2 font-medium">Payment ID</th></tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.razorpay_payment_id} className="border-t border-ink-800">
                  <td className="py-2">{fmtDate(p.created_at)}</td>
                  <td className="py-2">{fmtMoney(p.amount, p.currency)}</td>
                  <td className="py-2 capitalize">{p.status}</td>
                  <td className="py-2 font-mono text-xs text-neutral-500">{p.razorpay_payment_id}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-neutral-500">Invoices are emailed by Razorpay after each charge.</p>
        </div>
      )}
    </Section>
  );
}

// ─── API tokens ──────────────────────────────────────────────

function Tokens() {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [name, setName] = useState('');
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase!
      .from('api_tokens')
      .select('id, name, token_prefix, created_at, last_used_at, revoked_at')
      .order('created_at', { ascending: false });
    setTokens((data as Token[] | null) ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await callFunction<{ token: string }>('api-tokens', { body: { name } });
      setCreated(res.token);
      setName('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function revoke(id: string) {
    await supabase!.from('api_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', id);
    await load();
  }

  const active = tokens.filter((t) => !t.revoked_at);

  return (
    <Section id="tokens" title="API tokens">
      <p className="mb-5 text-sm text-neutral-400">
        For CI or AI agents: set <code className="text-neutral-200">FW3D_TOKEN</code> to install Pro items without
        <code className="text-neutral-200"> fw3d login</code>. Tokens only work while your subscription is active.
      </p>

      {created && (
        <div className="mb-5 rounded-xl border border-primary/40 bg-primary/5 p-4">
          <p className="mb-2 text-sm font-semibold text-white">Copy your new token now. It won’t be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-ink-950 px-3 py-2 font-mono text-xs text-primary">{created}</code>
            <button
              type="button"
              className="btn btn-ghost !py-1.5 text-xs"
              onClick={async () => {
                await navigator.clipboard.writeText(created);
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <button type="button" className="mt-3 text-xs text-neutral-400 hover:text-white" onClick={() => setCreated(null)}>I’ve saved it</button>
        </div>
      )}

      <form onSubmit={create} className="mb-5 flex gap-2">
        <label htmlFor="token-name" className="sr-only">Token name</label>
        <input
          id="token-name"
          placeholder="Token name, e.g. Vercel CI"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          className="flex-1 rounded-xl border border-ink-700 bg-ink-850 px-4 py-2 text-sm text-white placeholder:text-neutral-500"
        />
        <button type="submit" className="btn btn-primary">Create token</button>
      </form>
      {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}

      {active.length === 0 ? (
        <p className="text-sm text-neutral-500">No active tokens.</p>
      ) : (
        <ul className="divide-y divide-ink-800 text-sm">
          {active.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-white">{t.name}</p>
                <p className="font-mono text-xs text-neutral-500">
                  {t.token_prefix}… · created {fmtDate(t.created_at)} · {t.last_used_at ? `last used ${fmtDate(t.last_used_at)}` : 'never used'}
                </p>
              </div>
              <button type="button" className="text-xs text-red-300 hover:text-red-200" onClick={() => revoke(t.id)}>Revoke</button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ─── Downloads ───────────────────────────────────────────────

function Downloads() {
  const [rows, setRows] = useState<Download[] | undefined>(undefined);
  useEffect(() => {
    supabase!
      .from('downloads')
      .select('created_at, channel, item:items(slug, title)')
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setRows((data as unknown as Download[] | null) ?? []));
  }, []);

  return (
    <Section id="downloads" title="Recent downloads">
      {rows === undefined ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-neutral-500">
          Nothing yet. <a href="/" className="text-primary hover:underline">Browse components</a>
        </p>
      ) : (
        <ul className="divide-y divide-ink-800 text-sm">
          {rows.map((r, i) => (
            <li key={i} className="flex justify-between gap-3 py-2.5">
              {r.item ? <a href={`/items/${r.item.slug}`} className="text-white hover:text-primary">{r.item.title}</a> : <span>Removed item</span>}
              <span className="text-neutral-500">{r.channel.toUpperCase()} · {fmtDate(r.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ─── Page ────────────────────────────────────────────────────

function Profile({ session, pro }: { session: Session; pro: boolean | undefined }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="mb-1 text-3xl font-bold">Account</h1>
        <p className="text-sm text-neutral-400">
          {session.user.email} · {pro ? <span className="text-primary">Pro</span> : 'Free plan'}
        </p>
      </div>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={async () => {
          await supabase?.auth.signOut();
          location.href = '/';
        }}
      >
        Sign out
      </button>
    </div>
  );
}

export default function AccountApp() {
  const session = useSession();
  const pro = usePro(session);
  const [welcome, setWelcome] = useState(false);

  useEffect(() => {
    if (session === null && backendConfigured) location.replace(loginHref('/account'));
  }, [session]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('welcome')) {
      setWelcome(true);
      history.replaceState(null, '', '/account');
    }
  }, []);

  if (!backendConfigured) {
    return <div className="card p-6 text-sm text-neutral-300">Accounts aren’t configured yet. Set the Supabase environment variables and rebuild.</div>;
  }
  if (!session) {
    return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-2 border-ink-600 border-t-primary" /></div>;
  }

  return (
    <div className="space-y-6">
      <Profile session={session} pro={pro} />
      {welcome && (
        <div className="rounded-[var(--radius-card)] border border-primary/40 bg-primary/10 p-5">
          <p className="font-semibold text-white">Welcome to Pro 🎉</p>
          <p className="mt-1 text-sm text-neutral-300">
            Every item is unlocked. Install from your terminal with <code className="text-primary">npx fw3d@latest login</code>, then <code className="text-primary">add</code> any item.
          </p>
        </div>
      )}
      <Billing pro={pro} />
      <Tokens />
      <Downloads />
    </div>
  );
}
