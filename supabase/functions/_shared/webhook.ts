// Pure parsing of Razorpay webhook payloads (unit-tested in Node; no Deno APIs).

export interface WebhookPlan {
  event: string;
  /** Subscription to re-sync from the Razorpay API, if the event concerns one. */
  subscriptionId?: string;
  /** Payment to record, if the event carries one. */
  payment?: { id: string; amount: number; currency: string; status: string; invoiceId: string | null };
}

interface Entity<T> {
  entity: T;
}
interface RawPayload {
  event?: string;
  payload?: {
    subscription?: Entity<{ id: string }>;
    payment?: Entity<{ id: string; amount: number; currency: string; status: string; invoice_id?: string | null; subscription_id?: string }>;
  };
}

/** Events we act on. Others are acknowledged and ignored. */
export const HANDLED_EVENTS = new Set([
  'subscription.authenticated',
  'subscription.activated',
  'subscription.charged',
  'subscription.pending',
  'subscription.halted',
  'subscription.cancelled',
  'subscription.completed',
  'subscription.paused',
  'subscription.resumed',
  'subscription.updated',
  'payment.failed',
]);

export function planWebhook(body: unknown): WebhookPlan | null {
  const p = body as RawPayload;
  if (!p?.event || !HANDLED_EVENTS.has(p.event)) return null;

  const sub = p.payload?.subscription?.entity;
  const pay = p.payload?.payment?.entity;
  return {
    event: p.event,
    subscriptionId: sub?.id ?? pay?.subscription_id ?? undefined,
    payment: pay
      ? {
          id: pay.id,
          amount: pay.amount,
          currency: pay.currency,
          status: p.event === 'payment.failed' ? 'failed' : pay.status,
          invoiceId: pay.invoice_id ?? null,
        }
      : undefined,
  };
}
