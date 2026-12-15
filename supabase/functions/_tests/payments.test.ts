// Run: pnpm test:functions   (Node test runner + tsx; no Deno or network needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import {
  generateApiToken,
  isApiToken,
  sha256Hex,
  timingSafeEqual,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from '../_shared/crypto.ts';
import { planWebhook } from '../_shared/webhook.ts';

const SECRET = 'test_key_secret';
const WEBHOOK_SECRET = 'whsec_test';

test('checkout signature: accepts Razorpay-format HMAC of "payment_id|subscription_id"', async () => {
  const sig = createHmac('sha256', SECRET).update('pay_ABC123|sub_XYZ789').digest('hex');
  assert.equal(await verifyCheckoutSignature('pay_ABC123', 'sub_XYZ789', sig, SECRET), true);
});

test('checkout signature: rejects tampered ids, wrong secret, and empty values', async () => {
  const sig = createHmac('sha256', SECRET).update('pay_ABC123|sub_XYZ789').digest('hex');
  assert.equal(await verifyCheckoutSignature('pay_ABC124', 'sub_XYZ789', sig, SECRET), false);
  assert.equal(await verifyCheckoutSignature('pay_ABC123', 'sub_OTHER', sig, SECRET), false);
  assert.equal(await verifyCheckoutSignature('pay_ABC123', 'sub_XYZ789', sig, 'wrong'), false);
  assert.equal(await verifyCheckoutSignature('', 'sub_XYZ789', sig, SECRET), false);
  assert.equal(await verifyCheckoutSignature('pay_ABC123', 'sub_XYZ789', '', SECRET), false);
});

test('webhook signature: HMAC of the exact raw body', async () => {
  const raw = JSON.stringify({ event: 'subscription.charged', payload: {} });
  const sig = createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
  assert.equal(await verifyWebhookSignature(raw, sig, WEBHOOK_SECRET), true);
  // Re-serialized JSON (different whitespace) must NOT verify: always use the raw body
  assert.equal(await verifyWebhookSignature(JSON.stringify(JSON.parse(raw), null, 2), sig, WEBHOOK_SECRET), false);
  assert.equal(await verifyWebhookSignature(raw, sig, ''), false);
});

test('sha256Hex matches node:crypto', async () => {
  const token = generateApiToken();
  assert.equal(await sha256Hex(token), createHash('sha256').update(token).digest('hex'));
});

test('API tokens: prefix, length, uniqueness, detection', () => {
  const a = generateApiToken();
  const b = generateApiToken();
  assert.match(a, /^fw3d_[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
  assert.equal(isApiToken(a), true);
  assert.equal(isApiToken('eyJhbGciOiJIUzI1NiJ9.payload.sig'), false); // Supabase JWT
  assert.equal(isApiToken('fw3d_short'), false);
});

test('timingSafeEqual', () => {
  assert.equal(timingSafeEqual('abc', 'abc'), true);
  assert.equal(timingSafeEqual('abc', 'abd'), false);
  assert.equal(timingSafeEqual('abc', 'abcd'), false);
});

test('planWebhook: subscription.charged → sync subscription + record captured payment', () => {
  const plan = planWebhook({
    event: 'subscription.charged',
    payload: {
      subscription: { entity: { id: 'sub_1' } },
      payment: { entity: { id: 'pay_1', amount: 79900, currency: 'INR', status: 'captured', invoice_id: 'inv_1' } },
    },
  });
  assert.deepEqual(plan, {
    event: 'subscription.charged',
    subscriptionId: 'sub_1',
    payment: { id: 'pay_1', amount: 79900, currency: 'INR', status: 'captured', invoiceId: 'inv_1' },
  });
});

test('planWebhook: payment.failed without a subscription entity uses payment.subscription_id', () => {
  const plan = planWebhook({
    event: 'payment.failed',
    payload: { payment: { entity: { id: 'pay_2', amount: 79900, currency: 'INR', status: 'failed', subscription_id: 'sub_2' } } },
  });
  assert.equal(plan?.subscriptionId, 'sub_2');
  assert.equal(plan?.payment?.status, 'failed');
});

test('planWebhook: state-only events have no payment', () => {
  const plan = planWebhook({ event: 'subscription.cancelled', payload: { subscription: { entity: { id: 'sub_3' } } } });
  assert.equal(plan?.subscriptionId, 'sub_3');
  assert.equal(plan?.payment, undefined);
});

test('planWebhook: unknown or malformed events are ignored', () => {
  assert.equal(planWebhook({ event: 'order.paid', payload: {} }), null);
  assert.equal(planWebhook({}), null);
  assert.equal(planWebhook(null), null);
});
