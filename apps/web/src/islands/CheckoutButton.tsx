import { useState } from 'react';
import { backendConfigured, callFunction, FunctionError } from '../lib/supabase';
import { invalidatePro, loginHref, usePro, useSession } from '../lib/auth';
import { loadRazorpay, type RazorpayResponse } from '../lib/razorpay';

interface Props {
  siteName: string;
  planLabel: string;
}

type State = { kind: 'idle' } | { kind: 'busy'; label: string } | { kind: 'error'; message: string } | { kind: 'done' };

export default function CheckoutButton({ siteName, planLabel }: Props) {
  const session = useSession();
  const pro = usePro(session);
  const [state, setState] = useState<State>({ kind: 'idle' });

  if (!backendConfigured) {
    return (
      <button type="button" className="btn btn-primary mt-auto w-full opacity-60" disabled title="Payments are not configured yet">
        Subscribe (coming soon)
      </button>
    );
  }
  if (session === undefined || (session && pro === undefined)) {
    return <div className="mt-auto h-10" aria-hidden />;
  }
  if (!session) {
    return (
      <a href={loginHref('/pricing#subscribe')} className="btn btn-primary mt-auto w-full">
        Sign in to subscribe
      </a>
    );
  }
  if (pro || state.kind === 'done') {
    return (
      <a href="/account" className="btn btn-ghost mt-auto w-full">
        You’re Pro: manage subscription
      </a>
    );
  }

  async function subscribe() {
    try {
      setState({ kind: 'busy', label: 'Preparing checkout…' });
      const [Razorpay, sub] = await Promise.all([
        loadRazorpay(),
        callFunction<{ subscription_id: string; key_id: string; prefill: { email: string } }>('create-subscription'),
      ]);

      const rzp = new Razorpay({
        key: sub.key_id,
        subscription_id: sub.subscription_id,
        name: siteName,
        description: planLabel,
        prefill: sub.prefill,
        theme: { color: '#fcba03' },
        handler: async (resp: RazorpayResponse) => {
          setState({ kind: 'busy', label: 'Confirming payment…' });
          try {
            await callFunction('verify-subscription', { body: resp });
            invalidatePro();
            setState({ kind: 'done' });
            location.href = '/account?welcome=1';
          } catch (e) {
            // Payment went through but our confirmation failed: the webhook will still activate Pro.
            setState({
              kind: 'error',
              message: `${(e as Error).message}. If you were charged, Pro will activate within a few minutes. Check your account page.`,
            });
          }
        },
        modal: { ondismiss: () => setState({ kind: 'idle' }) },
      });
      rzp.on('payment.failed', (resp) =>
        setState({ kind: 'error', message: resp.error.description ?? 'Payment failed. No money was taken. Please try again.' }),
      );
      setState({ kind: 'busy', label: 'Waiting for payment…' });
      rzp.open();
    } catch (e) {
      const message = e instanceof FunctionError && e.status === 409 ? 'You already have an active subscription.' : (e as Error).message;
      setState({ kind: 'error', message });
    }
  }

  return (
    <div className="mt-auto space-y-3">
      <button type="button" className="btn btn-primary w-full" onClick={subscribe} disabled={state.kind === 'busy'}>
        {state.kind === 'busy' ? state.label : 'Subscribe'}
      </button>
      {state.kind === 'error' && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}
    </div>
  );
}
