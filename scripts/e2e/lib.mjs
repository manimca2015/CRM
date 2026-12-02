// Shared helpers for the browser smoke tests. Uses the locally installed Edge
// or Chrome through playwright-core, so no browser download is needed.
import { mkdirSync } from "node:fs"
import { chromium } from "playwright-core"

export const BASE = process.env.E2E_BASE_URL || "http://demo-org.localhost:3000"
export const PASSWORD = process.env.SEED_PASSWORD || process.env.E2E_PASSWORD
/** Set for a server using query routing (one host, ?tenant=slug). */
export const TENANT = process.env.E2E_TENANT || ""
export const SHOTS = process.env.E2E_SHOTS || "e2e-screenshots"

export async function launch() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel, headless: true })
    } catch {
      // try the next installed browser
    }
  }
  throw new Error("Neither Microsoft Edge nor Google Chrome could be launched.")
}

/** A signed-in page for one of the seeded demo accounts (owner | manager | rep). */
export async function signIn(browser, role, viewport = { width: 1440, height: 900 }) {
  if (!PASSWORD) throw new Error("Set SEED_PASSWORD to the demo accounts' password.")
  const context = await browser.newContext({ viewport })
  // Generous: the database may be on another continent from the test machine.
  context.setDefaultTimeout(40_000)
  const page = await context.newPage()
  const problems = []
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`))
  page.on("console", async (message) => {
    if (message.type() !== "error") return
    problems.push(`console: ${message.text().slice(0, 300)}`)
    if (process.env.E2E_STACKS) {
      // Error objects print as "%o"; pull their stacks out for debugging.
      const parts = await Promise.all(
        message.args().map((arg) =>
          arg.evaluate((v) => (v instanceof Error ? v.stack : typeof v === "string" ? v : "")).catch(() => "")
        )
      )
      console.log(`      stack> ${parts.join(" | ").slice(0, 3000)}`)
    }
  })
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`HTTP ${response.status()} ${response.url()}`)
  })
  page.__problems = problems
  // With query routing the workspace is picked by ?tenant= (then remembered).
  await page.goto(`${BASE}/login${TENANT ? `?tenant=${TENANT}` : ""}`)
  await page.getByLabel("Email").fill(`${role}@demo.test`)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL("**/dashboard", { timeout: 30_000 })
  return { context, page, problems }
}

export async function shot(page, name) {
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false })
}

let failures = 0
export function check(name, pass, detail = "") {
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`)
  if (!pass) failures++
}
export const failureCount = () => failures

/** Runs a step; a thrown error fails that step instead of the whole run. */
export async function step(name, page, fn) {
  const seen = page.__problems?.length ?? 0
  try {
    await fn()
    check(name, true)
  } catch (error) {
    check(name, false, String(error.message ?? error).split("\n")[0].slice(0, 200))
    await shot(page, `FAIL-${name.replace(/[^a-z0-9]+/gi, "-")}`).catch(() => {})
    // Leave no dialog open for the next step.
    await page.keyboard.press("Escape").catch(() => {})
  }
  // Attribute browser errors to the step that caused them.
  for (const problem of (page.__problems ?? []).slice(seen)) {
    console.log(`      ! during "${name}": ${problem.split("\n")[0].slice(0, 220)}`)
  }
}
