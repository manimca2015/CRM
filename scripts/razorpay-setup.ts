// Creates the three monthly Razorpay Plans the billing page subscribes
// workspaces to, and prints the env lines to paste into .env.
//
//   tsx --env-file=.env scripts/razorpay-setup.ts            create missing plans
//   tsx --env-file=.env scripts/razorpay-setup.ts --dry-run  only print what would be created
//   tsx --env-file=.env scripts/razorpay-setup.ts --live     allow a live (rzp_live_) key
//
// It never writes to .env, never prints the key secret, and skips any plan
// whose RAZORPAY_PLAN_* variable is already set. Razorpay plans cannot be
// edited or deleted once created, so check the amounts below first.

import Razorpay from "razorpay"
import { PLANS, PLAN_ORDER } from "../src/lib/plans"

// PLACEHOLDER PRICES: edit before running.
// Amounts are per month in the SMALLEST unit of the currency (paise for INR,
// cents for USD): 249900 = INR 2,499.00. The `priceMonthly` figures in
// src/lib/plans.ts are display-only and are not used here.
const AMOUNTS: Record<string, Record<(typeof PLAN_ORDER)[number], number>> = {
  INR: { starter: 249900, pro: 649900, agency: 1649900 },
  USD: { starter: 2900, pro: 7900, agency: 19900 },
}

const args = new Set(process.argv.slice(2))
const dryRun = args.has("--dry-run")
const allowLive = args.has("--live")

function fail(message: string): never {
  console.error(`razorpay-setup: ${message}`)
  process.exit(1)
}

async function main() {
  const unknown = [...args].filter((arg) => arg !== "--dry-run" && arg !== "--live")
  if (unknown.length) fail(`unknown argument ${unknown.join(", ")}. Use --dry-run and/or --live.`)

  const keyId = process.env.RAZORPAY_KEY_ID
  const keySecret = process.env.RAZORPAY_KEY_SECRET
  if (!keyId || !keySecret) fail("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in .env.")

  const live = keyId.startsWith("rzp_live_")
  if (live && !allowLive) {
    fail(
      "RAZORPAY_KEY_ID is a LIVE key. Plans created with it are real and permanent. Re-run with --live if that is what you want."
    )
  }

  const currency = (process.env.RAZORPAY_PLAN_CURRENCY || "INR").toUpperCase()
  const amounts = AMOUNTS[currency]
  if (!amounts) {
    fail(
      `no amounts defined for ${currency}. Add a row for it to AMOUNTS in scripts/razorpay-setup.ts (${Object.keys(AMOUNTS).join(", ")} exist).`
    )
  }

  console.log(
    `Mode: ${live ? "LIVE" : "test"}${dryRun ? " (dry run, nothing is created)" : ""} · currency ${currency}\n`
  )

  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret })
  const lines: string[] = []

  for (const id of PLAN_ORDER) {
    const plan = PLANS[id]
    const existing = process.env[plan.razorpayPlanEnv]
    if (existing) {
      console.log(`${plan.name}: ${plan.razorpayPlanEnv} is already set (${existing}), skipping.`)
      continue
    }

    const request = {
      period: "monthly" as const,
      interval: 1,
      item: {
        name: `${plan.name} plan`,
        description: plan.description,
        amount: amounts[id],
        currency,
      },
      notes: { plan: id },
    }
    const price = `${(request.item.amount / 100).toFixed(2)} ${currency} / month`

    if (dryRun) {
      console.log(`${plan.name}: would create "${request.item.name}" at ${price}`)
      continue
    }

    try {
      const created = await razorpay.plans.create(request)
      console.log(`${plan.name}: created ${created.id} at ${price}`)
      lines.push(`${plan.razorpayPlanEnv}=${created.id}`)
    } catch (error) {
      const e = error as { statusCode?: number; error?: { description?: string } }
      console.error(
        `${plan.name}: could not be created (${e.statusCode ?? "no response"}${e.error?.description ? `: ${e.error.description}` : ""}).`
      )
      process.exitCode = 1
    }
  }

  if (lines.length) {
    console.log(`\nAdd these lines to .env, then restart the server:\n\n${lines.join("\n")}\n`)
  } else if (!dryRun) {
    console.log("\nNothing was created.")
  }
}

main().catch(() => fail("unexpected error."))
