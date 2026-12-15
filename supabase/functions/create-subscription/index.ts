// POST {}  (user JWT) → { subscription_id, key_id, prefill }
// Starts a Razorpay subscription for the signed-in user. The browser then opens Razorpay Checkout.
import { HttpError, env, json, serve } from '../_shared/http.ts';
import { adminClient, hasPro, requireCaller } from '../_shared/supabase.ts';
import { razorpay } from '../_shared/razorpay.ts';

serve(['POST'], async (req) => {
  const user = await requireCaller(req);
  if (await hasPro(user.id)) throw new HttpError(409, 'You already have an active Pro subscription');

  const planId = env('RAZORPAY_PLAN_PRO_MONTHLY');
  const db = adminClient();

  // Reuse a recent unfinished checkout instead of creating duplicates (double clicks, page reloads)
  const { data: open } = await db
    .from('subscriptions')
    .select('razorpay_subscription_id, created_at')
    .eq('user_id', user.id)
    .eq('razorpay_plan_id', planId)
    .eq('status', 'created')
    .gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let subscriptionId = open?.razorpay_subscription_id as string | undefined;
  if (!subscriptionId) {
    const sub = await razorpay.createSubscription(planId, user.id);
    subscriptionId = sub.id;
    const { error } = await db.from('subscriptions').insert({
      user_id: user.id,
      razorpay_subscription_id: sub.id,
      razorpay_plan_id: planId,
      status: sub.status,
      raw: sub,
    });
    if (error) throw error;
  }

  return json(req, {
    subscription_id: subscriptionId,
    key_id: env('RAZORPAY_KEY_ID'),
    prefill: { email: user.email ?? '' },
  });
});
