// POST { razorpay_payment_id, razorpay_subscription_id, razorpay_signature }  (user JWT) → { is_pro, status }
// Called by the Checkout success handler. Verifies the signature, then syncs the real state from Razorpay.
// Webhooks remain the source of truth; this just makes access instant after paying.
import { HttpError, env, json, readJson, serve } from '../_shared/http.ts';
import { adminClient, hasPro, requireCaller } from '../_shared/supabase.ts';
import { verifyCheckoutSignature } from '../_shared/crypto.ts';
import { syncSubscription } from '../_shared/razorpay.ts';

interface Body {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

serve(['POST'], async (req) => {
  const user = await requireCaller(req);
  const body = await readJson<Body>(req);

  const ok = await verifyCheckoutSignature(
    body.razorpay_payment_id,
    body.razorpay_subscription_id,
    body.razorpay_signature,
    env('RAZORPAY_KEY_SECRET'),
  );
  if (!ok) throw new HttpError(400, 'Payment signature verification failed');

  // The subscription must belong to the caller
  const { data: row } = await adminClient()
    .from('subscriptions')
    .select('user_id')
    .eq('razorpay_subscription_id', body.razorpay_subscription_id)
    .maybeSingle();
  if (!row || row.user_id !== user.id) throw new HttpError(403, 'Subscription does not belong to this account');

  const sub = await syncSubscription(body.razorpay_subscription_id, user.id);
  return json(req, { is_pro: await hasPro(user.id), status: sub.status });
});
