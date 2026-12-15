// POST {}  (user JWT) → { status, current_end }
// Cancels at the end of the billing cycle: the user keeps Pro until current_end.
import { HttpError, json, serve } from '../_shared/http.ts';
import { adminClient, requireCaller } from '../_shared/supabase.ts';
import { razorpay, syncSubscription } from '../_shared/razorpay.ts';

serve(['POST'], async (req) => {
  const user = await requireCaller(req);
  const db = adminClient();

  const { data: sub } = await db
    .from('subscriptions')
    .select('razorpay_subscription_id, cancel_at_cycle_end')
    .eq('user_id', user.id)
    .in('status', ['active', 'authenticated', 'pending'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!sub) throw new HttpError(404, 'No active subscription to cancel');
  if (sub.cancel_at_cycle_end) throw new HttpError(409, 'Cancellation is already scheduled');

  await razorpay.cancelSubscription(sub.razorpay_subscription_id, true);
  await db.from('subscriptions').update({ cancel_at_cycle_end: true }).eq('razorpay_subscription_id', sub.razorpay_subscription_id);
  const synced = await syncSubscription(sub.razorpay_subscription_id, user.id);

  return json(req, { status: synced.status, current_end: synced.current_end, cancel_at_cycle_end: true });
});
