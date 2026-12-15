import { HttpError, env } from './http.ts';
import { adminClient } from './supabase.ts';

const API = 'https://api.razorpay.com/v1';

export interface RzpSubscription {
  id: string;
  plan_id: string;
  status: 'created' | 'authenticated' | 'active' | 'pending' | 'halted' | 'cancelled' | 'completed' | 'expired' | 'paused';
  current_start: number | null;
  current_end: number | null;
  ended_at: number | null;
  charge_at: number | null;
  short_url?: string;
  notes: Record<string, string> | [];
}

export interface RzpPayment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  invoice_id?: string | null;
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const auth = btoa(`${env('RAZORPAY_KEY_ID')}:${env('RAZORPAY_KEY_SECRET')}`);
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('razorpay', method, path, res.status, data);
    throw new HttpError(502, data?.error?.description ?? `Razorpay error (${res.status})`);
  }
  return data as T;
}

export const razorpay = {
  createSubscription: (planId: string, userId: string) =>
    call<RzpSubscription>('POST', '/subscriptions', {
      plan_id: planId,
      total_count: 120, // 10 years of monthly cycles; the user cancels whenever they like
      quantity: 1,
      customer_notify: 1, // Razorpay sends the RBI-mandated pre-debit notifications
      notes: { user_id: userId },
    }),
  getSubscription: (id: string) => call<RzpSubscription>('GET', `/subscriptions/${id}`),
  cancelSubscription: (id: string, atCycleEnd = true) =>
    call<RzpSubscription>('POST', `/subscriptions/${id}/cancel`, { cancel_at_cycle_end: atCycleEnd ? 1 : 0 }),
};

const ts = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toISOString() : null);

/**
 * The "sync, don't trust the event" rule (docs/04-payments-razorpay.md):
 * always fetch the current subscription from Razorpay and upsert it.
 */
export async function syncSubscription(subscriptionId: string, fallbackUserId?: string) {
  const sub = await razorpay.getSubscription(subscriptionId);
  const notes = Array.isArray(sub.notes) ? {} : sub.notes;
  const userId = notes.user_id ?? fallbackUserId;
  if (!userId) throw new Error(`Subscription ${sub.id} has no user_id in notes`);

  const { data, error } = await adminClient()
    .from('subscriptions')
    .upsert(
      {
        razorpay_subscription_id: sub.id,
        razorpay_plan_id: sub.plan_id,
        user_id: userId,
        status: sub.status,
        current_start: ts(sub.current_start),
        current_end: ts(sub.current_end),
        ended_at: ts(sub.ended_at),
        raw: sub,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'razorpay_subscription_id' },
    )
    .select('id, user_id, status, current_end, cancel_at_cycle_end')
    .single();
  if (error) throw error;
  return data as { id: string; user_id: string; status: string; current_end: string | null; cancel_at_cycle_end: boolean };
}
