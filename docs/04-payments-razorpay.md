# 04 · Payments: Razorpay Subscriptions

## Setup (start early: account activation can take days)
1. Create a Razorpay account and complete KYC. The website must be live with these pages, or activation is rejected: **Terms, Privacy, Refund & Cancellation, Contact, Shipping/Delivery** ("digital delivery, no physical shipping"), and **Pricing**.
2. Enable **Subscriptions** on the account. If you'll charge foreign cards, also apply for **International Payments**, and check that recurring payments on international cards are allowed for your account and currency.
3. In the Dashboard, create **Plans**: `pro_monthly_inr` (₹799/month, price to be confirmed). Later: `pro_monthly_usd` and `pro_yearly_*`.
4. Add a **Webhook** pointing to `https://<project>.supabase.co/functions/v1/razorpay-webhook` with a strong secret, subscribed to:
   `subscription.authenticated, subscription.activated, subscription.charged, subscription.pending, subscription.halted, subscription.cancelled, subscription.completed, subscription.paused, subscription.resumed, subscription.updated, payment.failed`
5. Secrets go in Supabase: `supabase secrets set RAZORPAY_KEY_ID=… RAZORPAY_KEY_SECRET=… RAZORPAY_WEBHOOK_SECRET=…`. Only `RAZORPAY_KEY_ID` is also set on Render (public).

Use **Test mode** keys locally and on staging. Use **Live mode** keys only in production.

## Subscribe flow

```mermaid
sequenceDiagram
  participant U as Browser (/pricing)
  participant F as Edge Functions
  participant R as Razorpay
  participant DB as Postgres

  U->>F: POST create-subscription (JWT, plan=pro_monthly_inr)
  F->>DB: already Pro? → 409. Open 'created' sub? → reuse it
  F->>R: POST /v1/subscriptions {plan_id, total_count:120, customer_notify:1, notes:{user_id}}
  R-->>F: {id: sub_XXX, status: created}
  F->>DB: insert subscriptions(status=created)
  F-->>U: {subscription_id, key_id}
  U->>R: Razorpay Checkout.open({key, subscription_id, prefill, handler})
  R-->>U: {razorpay_payment_id, razorpay_subscription_id, razorpay_signature}
  U->>F: POST verify-subscription
  F->>F: HMAC_SHA256(payment_id + "|" + subscription_id, KEY_SECRET) == signature?
  F->>R: GET /v1/subscriptions/sub_XXX  (sync real state)
  F->>DB: upsert subscription (status, current_start, current_end)
  F-->>U: {is_pro: true}
  R-->>F: webhooks (activated, charged, …) arrive asynchronously
  F->>DB: verify signature, dedupe, sync subscription, record payment
```

### The "sync, don't trust the event" rule
Webhooks can arrive late, twice or out of order. So every handler, whether the verify endpoint or a webhook, calls one function:

```ts
async function syncSubscription(rzpSubId: string) {
  const sub = await razorpay.get(`/v1/subscriptions/${rzpSubId}`); // the current truth
  await db.from('subscriptions').upsert({
    razorpay_subscription_id: sub.id,
    razorpay_plan_id: sub.plan_id,
    user_id: sub.notes.user_id,
    status: sub.status,
    current_start: toTs(sub.current_start),
    current_end: toTs(sub.current_end),
    // cancel_at_cycle_end is set by cancel-subscription itself, not derived here
    ended_at: toTs(sub.ended_at),
    raw: sub,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'razorpay_subscription_id' });
}
```
The event payload is used only to know **which** subscription changed, and to record payments from `subscription.charged` and `payment.failed`.

### Webhook handler outline
```ts
Deno.serve(async (req) => {
  const body = await req.text();                                 // raw body is required for the HMAC
  const sig  = req.headers.get('x-razorpay-signature') ?? '';
  if (!(await hmacEquals(body, sig, Deno.env.get('RAZORPAY_WEBHOOK_SECRET')!)))
    return new Response('bad signature', { status: 400 });

  const eventId = req.headers.get('x-razorpay-event-id')!;
  const { error } = await db.from('webhook_events')
    .insert({ event_id: eventId, event: JSON.parse(body).event, payload: JSON.parse(body) });
  if (error?.code === '23505') return new Response('duplicate', { status: 200 });  // already seen

  // …route by event → syncSubscription() / record payment…
  return new Response('ok', { status: 200 });                    // respond fast
});
```
Deploy this function with `--no-verify-jwt`, because Razorpay doesn't send a Supabase JWT.

## Subscription states → access

| Razorpay status | Meaning | Pro access? |
|---|---|---|
| `created` | Checkout not finished | ❌ |
| `authenticated` | Mandate set up, first charge pending | ❌ (becomes `active` after the charge) |
| `active` | Paid for the current cycle | ✅ |
| `pending` | Renewal charge failed and Razorpay is retrying | ✅ for a 3-day grace period, with an in-app banner |
| `halted` | All retries failed | ❌, prompt to update the payment method |
| `cancelled` | Cancelled | ✅ until `current_end`, then ❌ |
| `completed` / `expired` | Ended | ❌ |
| `paused` | Paused by an admin | ❌ |

The SQL function `has_pro()` in [03-database.md](03-database.md) implements this table. Keep the two in sync.

## Cancel and resubscribe
- **Cancel:** `cancel-subscription` calls `POST /v1/subscriptions/:id/cancel` with `{ cancel_at_cycle_end: 1 }`. The user keeps Pro until the period ends. The account page shows "Pro until 14 Jan 2027".
- **Resubscribe after it ends:** creates a new subscription (a new row). History is kept.
- **Change payment method / halted:** link to the subscription's `short_url` (Razorpay-hosted page), or create a new subscription.

## Account page (billing section)
- Plan, status, next charge date (`current_end`), payment method hint.
- Invoice list from `payments` (Razorpay generates subscription invoices, which we link to).
- Buttons: Cancel, Resume (if cancellation is scheduled and the API allows it), Update payment.

## Pricing and currency
- Start with **INR only** (₹799/month suggested, to be decided).
- Add a USD plan after international payments are approved. The pricing page picks the currency from the browser locale, and the user can switch manually.
- Prices on the site are read from a small `plans` config in the repo, which must match the Dashboard plan IDs.

## Tax and compliance (check with a CA)
- Register for **GST** if needed. Show GSTIN on invoices (configured in the Razorpay Dashboard).
- Selling to foreign customers is usually an **export of services**: zero-rated with an LUT filed. Confirm this with your CA.
- RBI e-mandate rules: cards and UPI Autopay need extra authentication (AFA) above the current limit. A small monthly price stays well below it. Razorpay sends the required pre-debit notifications when `customer_notify: 1`.
- Refund policy suggestion: no refunds for partial months; full refund on request within 7 days of the **first** charge if fewer than 5 Pro items were downloaded.

## Testing checklist
- [ ] Test-mode subscription with a test card / UPI → `active` → Pro gating unlocks.
- [ ] Replay the same webhook twice → processed once.
- [ ] Send webhooks out of order → final state still correct (thanks to the sync rule).
- [ ] Invalid signature → 400, nothing written.
- [ ] Cancel at cycle end → still Pro → simulate period end → not Pro.
- [ ] Failed renewal → `pending` (grace) → `halted` → not Pro.
- [ ] Two quick clicks on "Subscribe" → only one subscription is created.
