// Razorpay → POST (no JWT; authenticated by X-Razorpay-Signature).
// Source of truth for subscription state. Idempotent: each x-razorpay-event-id is processed once.
import { env } from '../_shared/http.ts';
import { sha256Hex, verifyWebhookSignature } from '../_shared/crypto.ts';
import { adminClient } from '../_shared/supabase.ts';
import { syncSubscription } from '../_shared/razorpay.ts';
import { planWebhook } from '../_shared/webhook.ts';

const reply = (status: number, text: string) => new Response(text, { status });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, 'method not allowed');

  const raw = await req.text(); // the raw body is required for the HMAC
  if (!(await verifyWebhookSignature(raw, req.headers.get('x-razorpay-signature') ?? '', env('RAZORPAY_WEBHOOK_SECRET')))) {
    return reply(400, 'bad signature');
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, 'bad json');
  }
  const eventName = (body as { event?: string }).event ?? 'unknown';
  const eventId = req.headers.get('x-razorpay-event-id') ?? `${eventName}:${await sha256Hex(raw)}`;

  const db = adminClient();
  // Record the event; if it was already processed successfully, acknowledge and stop.
  await db.from('webhook_events').upsert({ event_id: eventId, event: eventName, payload: body }, { onConflict: 'event_id', ignoreDuplicates: true });
  const { data: seen } = await db.from('webhook_events').select('processed_at').eq('event_id', eventId).single();
  if (seen?.processed_at) return reply(200, 'duplicate');

  const plan = planWebhook(body);
  if (!plan) {
    await db.from('webhook_events').update({ processed_at: new Date().toISOString() }).eq('event_id', eventId);
    return reply(200, 'ignored');
  }

  try {
    let subRow: { id: string; user_id: string } | undefined;
    if (plan.subscriptionId) subRow = await syncSubscription(plan.subscriptionId);

    if (plan.payment && subRow) {
      const { error } = await db.from('payments').upsert(
        {
          razorpay_payment_id: plan.payment.id,
          user_id: subRow.user_id,
          subscription_id: subRow.id,
          razorpay_invoice_id: plan.payment.invoiceId,
          amount: plan.payment.amount,
          currency: plan.payment.currency,
          status: plan.payment.status,
        },
        { onConflict: 'razorpay_payment_id' },
      );
      if (error) throw error;
    }

    await db.from('webhook_events').update({ processed_at: new Date().toISOString(), error: null }).eq('event_id', eventId);
    return reply(200, 'ok');
  } catch (e) {
    console.error('webhook failed', eventId, e);
    await db.from('webhook_events').update({ error: String((e as Error)?.message ?? e) }).eq('event_id', eventId);
    return reply(500, 'retry'); // Razorpay retries; processed_at is still null so the retry re-runs
  }
});
