import "server-only"

import Razorpay from "razorpay"

// Razorpay is optional: without the key pair the billing page shows the plans
// with a notice instead of subscribe buttons.

export const razorpayConfigured = () =>
  Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)

/**
 * The webhook secret is set up separately from the API keys. Without it,
 * subscriptions still work (Checkout + manual refresh) but renewals and
 * cancellations made at Razorpay do not sync on their own.
 */
export const razorpayWebhookConfigured = () => Boolean(process.env.RAZORPAY_WEBHOOK_SECRET)

let client: Razorpay | null = null

/** Lazily constructed so importing this module never needs the keys. */
export function getRazorpay(): Razorpay {
  const key_id = process.env.RAZORPAY_KEY_ID
  const key_secret = process.env.RAZORPAY_KEY_SECRET
  if (!key_id || !key_secret) throw new Error("Razorpay is not configured.")
  client ??= new Razorpay({ key_id, key_secret })
  return client
}

/** The public key id, which Razorpay Checkout needs in the browser. */
export function razorpayKeyId() {
  const keyId = process.env.RAZORPAY_KEY_ID
  if (!keyId) throw new Error("Razorpay is not configured.")
  return keyId
}

/**
 * Server-only. Signs Checkout callbacks; never send it to a client or log it.
 */
export function razorpayKeySecret() {
  const secret = process.env.RAZORPAY_KEY_SECRET
  if (!secret) throw new Error("Razorpay is not configured.")
  return secret
}

/**
 * Razorpay's own explanation of a rejected request (a 4xx), which is written
 * for merchants' customers and safe to show; null for anything else.
 */
export function razorpayErrorDescription(error: unknown): string | null {
  const e = error as { statusCode?: number; error?: { description?: unknown } } | null
  const description = e?.error?.description
  if (!e?.statusCode || e.statusCode < 400 || e.statusCode >= 500) return null
  // Authentication failures are about our keys, not something to show a tenant.
  if (e.statusCode === 401) return null
  return typeof description === "string" && description ? description : null
}
