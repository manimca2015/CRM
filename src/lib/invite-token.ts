import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"

// Invite tokens are `<random>.<hmac(random)>`. The signature lets us reject
// forged/garbled tokens without touching the database, and only a SHA-256 of
// the token is stored, so a database leak does not leak usable invites.

function secret() {
  const value = process.env.BETTER_AUTH_SECRET
  if (!value) throw new Error("BETTER_AUTH_SECRET is not set.")
  return value
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(`invite:${payload}`).digest("base64url")
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

export function createInviteToken() {
  const payload = randomBytes(32).toString("base64url")
  const token = `${payload}.${sign(payload)}`
  return { token, tokenHash: hashInviteToken(token) }
}

/** True when the token was issued by this app (signature matches). */
export function verifyInviteToken(token: string) {
  const [payload, signature, ...rest] = token.split(".")
  if (!payload || !signature || rest.length) return false
  const expected = Buffer.from(sign(payload))
  const actual = Buffer.from(signature)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000
