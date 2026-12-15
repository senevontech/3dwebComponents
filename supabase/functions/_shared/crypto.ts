// Web Crypto only: runs unchanged in Deno (Edge Functions) and Node (unit tests).

const enc = new TextEncoder();

export const toHex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

export async function sha256Hex(message: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(message)));
}

/** Constant-time string comparison (avoids leaking how many characters matched). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Razorpay webhook: X-Razorpay-Signature = HMAC_SHA256(raw body, webhook secret). */
export async function verifyWebhookSignature(rawBody: string, signature: string, secret: string) {
  if (!signature || !secret) return false;
  return timingSafeEqual(await hmacSha256Hex(secret, rawBody), signature);
}

/** Razorpay Checkout (subscriptions): signature = HMAC_SHA256(payment_id + "|" + subscription_id, key secret). */
export async function verifyCheckoutSignature(
  paymentId: string,
  subscriptionId: string,
  signature: string,
  keySecret: string,
) {
  if (!paymentId || !subscriptionId || !signature || !keySecret) return false;
  return timingSafeEqual(await hmacSha256Hex(keySecret, `${paymentId}|${subscriptionId}`), signature);
}

export const API_TOKEN_PREFIX = 'fw3d_';

/** New API token: fw3d_<32 random bytes, base64url>. Only its sha256 is stored. */
export function generateApiToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return API_TOKEN_PREFIX + b64;
}

export const isApiToken = (value: string) => value.startsWith(API_TOKEN_PREFIX) && value.length >= 40;
