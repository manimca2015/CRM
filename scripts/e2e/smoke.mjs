// Browser smoke test: drives the real UI as owner and as rep.
//
//   SEED_PASSWORD=... node scripts/e2e/smoke.mjs
//
// Needs a running server (E2E_BASE_URL, default http://demo-org.localhost:3000)
// and the seeded demo workspace. Everything it creates is named "E2E ..." and
// is deleted again at the end.
import { writeFileSync, mkdirSync } from "node:fs"
import { BASE, SHOTS, check, failureCount, launch, shot, signIn, step } from "./lib.mjs"

const stamp = Date.now().toString(36)
const CONTACT = { first: "E2E", last: `Tester${stamp}` }
const COMPANY = `E2E Company ${stamp}`
const DEAL = `E2E Deal ${stamp}`
const TASK = `E2E Task ${stamp}`
const NOTE = `E2E note ${stamp}`

const browser = await launch()
// Lists render a table and a card layout; only one is visible per breakpoint.
const visible = (locator) => locator.locator("visible=true").first()

// ---------------------------------------------------------------- owner ----
const owner = await signIn(browser, "owner")
const page = owner.page

await step("dashboard shows KPI tiles", page, async () => {
  await page.getByText("Open pipeline").locator("visible=true").first().waitFor()
  await page.getByText("Win rate").locator("visible=true").first().waitFor()
  await shot(page, "01-dashboard-desktop")
})

await step("create company", page, async () => {
  await page.goto(`${BASE}/companies`)
  await page.getByRole("button", { name: "New company" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Name").fill(COMPANY)
  await dialog.getByRole("button", { name: /^(Add|Create) company$/ }).click()
  await page.getByRole("link", { name: COMPANY }).locator("visible=true").first().waitFor({ timeout: 40_000 })
})

await step("create contact linked to company", page, async () => {
  await page.goto(`${BASE}/contacts`)
  await page.getByRole("button", { name: "New contact" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("First name").fill(CONTACT.first)
  await dialog.getByLabel("Last name").fill(CONTACT.last)
  await dialog.getByLabel("Email").fill(`e2e.${stamp}@example.test`)
  await dialog.getByLabel("Company").selectOption({ label: COMPANY })
  await dialog.getByLabel("Lead source").selectOption({ label: "Referral" })
  await dialog.getByRole("button", { name: "Add contact" }).click()
  await page.getByRole("link", { name: `${CONTACT.first} ${CONTACT.last}` }).locator("visible=true").first().waitFor({ timeout: 40_000 })
})

await step("contact form rejects a bad email with a field error", page, async () => {
  await page.getByRole("button", { name: "New contact" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("First name").fill("Bad")
  await dialog.getByLabel("Last name").fill("Email")
  // type=email would be blocked by the browser; bypass it to reach the server check.
  await dialog.getByLabel("Email").evaluate((el) => el.setAttribute("type", "text"))
  await dialog.getByLabel("Email").fill("not-an-email")
  await dialog.getByRole("button", { name: "Add contact" }).click()
  await dialog.getByText(/email/i).filter({ hasNotText: /^Email$/ }).locator("visible=true").first().waitFor({ timeout: 30_000 })
  await page.keyboard.press("Escape")
  check("bad contact was not created", (await page.getByRole("link", { name: "Bad Email" }).count()) === 0)
})

await step("full-text search finds the contact", page, async () => {
  await page.goto(`${BASE}/contacts?q=${CONTACT.last.slice(0, 8)}`)
  await page.getByRole("link", { name: `${CONTACT.first} ${CONTACT.last}` }).locator("visible=true").first().waitFor()
})

let dealUrl = ""
await step("create deal", page, async () => {
  await page.goto(`${BASE}/deals`)
  await page.getByRole("button", { name: "New deal" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Title").fill(DEAL)
  await dialog.getByLabel("Value").fill("4321")
  await dialog.getByRole("button", { name: "Create deal" }).click()
  await page.getByRole("link", { name: DEAL }).locator("visible=true").first().waitFor({ timeout: 40_000 })
  await shot(page, "02-kanban-desktop")
})

await step("move deal to Qualified from the card menu", page, async () => {
  await page.getByRole("button", { name: `Actions for ${DEAL}` }).click()
  await page.getByRole("menuitemradio", { name: "Qualified" }).click()
  const column = page.getByRole("region", { name: /Qualified/ }).or(page.locator("section,div").filter({ has: page.getByRole("heading", { name: "Qualified" }) }).last())
  await column.getByRole("link", { name: DEAL }).locator("visible=true").first().waitFor({ timeout: 40_000 })
})

await step("drag deal to Proposal with the mouse", page, async () => {
  const card = page.getByRole("button", { name: new RegExp(`^${DEAL}`) }).first()
  const target = page.getByRole("link", { name: "Globex plant rollout" }).first()
  // Let the previous move settle so the card is where the server says it is.
  await page.waitForTimeout(1500)
  const from = await card.boundingBox()
  const to = await target.boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + 12)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + 30, { steps: 5 })
  await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 20 })
  await page.waitForTimeout(300)
  // A last nudge so the drop target is computed from a settled layout.
  await page.mouse.move(to.x + to.width / 2 + 4, to.y + 14, { steps: 4 })
  await page.waitForTimeout(300)
  await page.mouse.up()
  await page.waitForTimeout(1500)
  // The server is the judge: reload and read the stage from the detail page.
  await page.reload()
  await page.getByRole("link", { name: DEAL }).locator("visible=true").first().click()
  await page.waitForURL("**/deals/*")
  dealUrl = page.url()
  await page.getByText("Proposal").locator("visible=true").first().waitFor({ timeout: 40_000 })
})

await step("deal timeline recorded the stage changes", page, async () => {
  if (!dealUrl) {
    await page.goto(`${BASE}/deals`)
    await page.getByRole("link", { name: DEAL }).locator("visible=true").first().click()
    await page.waitForURL("**/deals/*")
    dealUrl = page.url()
  }
  await page.getByText(/Moved from .* to /).locator("visible=true").first().waitFor({ timeout: 40_000 })
})

await step("log a note on the deal", page, async () => {
  const box = page.getByRole("textbox").filter({ hasNot: page.locator("[type=search]") }).first()
  await page.getByPlaceholder(/note|happened|write/i).first().fill(NOTE).catch(async () => box.fill(NOTE))
  await page.getByRole("button", { name: /^(Log|Add|Save)( note| activity)?$/ }).locator("visible=true").first().click()
  await page.getByText(NOTE).locator("visible=true").first().waitFor({ timeout: 40_000 })
})

await step("upload, list and delete an attachment", page, async () => {
  mkdirSync(SHOTS, { recursive: true })
  const file = `${SHOTS}/e2e-${stamp}.txt`
  writeFileSync(file, `attachment smoke test ${stamp}\n`)
  await page.locator('input[type="file"]').first().setInputFiles(file)
  await page.getByText(`e2e-${stamp}.txt`).locator("visible=true").first().waitFor({ timeout: 30_000 })
  // The row appears as soon as the upload starts; wait until it is confirmed.
  await page.waitForTimeout(2500)
  // The presigned URL has an attachment disposition: the browser saves the
  // file and the page stays put.
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 40_000 }).catch(() => null),
    page.getByRole("button", { name: new RegExp(`Download.*e2e-${stamp}`) }).locator("visible=true").first().click(),
  ])
  const url = download ? new URL(download.url()) : null
  check(
    "download is the original file, from a short-lived presigned URL in this tenant's folder",
    Boolean(url) &&
      download.suggestedFilename() === `e2e-${stamp}.txt` &&
      url.pathname.includes("/tenants/") &&
      Number(url.searchParams.get("X-Amz-Expires")) <= 60,
    url ? `${download.suggestedFilename()}, expires in ${url.searchParams.get("X-Amz-Expires")}s` : "no download"
  )
  check("page stayed on the deal after downloading", /\/deals\//.test(page.url()))
  await page.getByRole("button", { name: new RegExp(`Delete.*e2e-${stamp}`) }).locator("visible=true").first().click()
  await page.getByRole("alertdialog").getByRole("button", { name: /Delete/ }).click()
  await page.getByText(`e2e-${stamp}.txt`).locator("visible=true").first().waitFor({ state: "hidden", timeout: 40_000 })
  await shot(page, "03-deal-detail-desktop")
})

await step("create a task and complete it", page, async () => {
  await page.goto(`${BASE}/tasks`)
  await page.getByRole("button", { name: "New task" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Task").fill(TASK)
  const related = dialog.getByLabel(/Related to/)
  const options = await related.locator("option").allInnerTexts()
  check("task can be linked to a contact or deal", options.length > 1, `${options.length} options`)
  await dialog.getByRole("button", { name: "Add task" }).click()
  await visible(page.getByText(TASK)).waitFor({ timeout: 40_000 })
  await visible(page.getByRole("checkbox", { name: new RegExp(TASK) })).click()
  await page.getByText("Task completed").locator("visible=true").first().waitFor({ timeout: 40_000 })
  await page.goto(`${BASE}/tasks?filter=completed`)
  await visible(page.getByText(TASK)).waitFor({ timeout: 40_000 })
})

await step("command palette finds the deal", page, async () => {
  await page.goto(`${BASE}/dashboard`)
  await page.keyboard.press("Control+k")
  await page.getByRole("dialog").getByRole("combobox").fill(DEAL.slice(0, 12))
  await page.getByRole("option", { name: new RegExp(DEAL) }).locator("visible=true").first().waitFor({ timeout: 40_000 })
  await page.keyboard.press("Escape")
})

for (const path of ["", "/branding", "/pipeline", "/fields", "/team", "/domain", "/billing"]) {
  await step(`settings${path || "/general"} renders for owner`, page, async () => {
    await page.goto(`${BASE}/settings${path}`)
    await page.getByRole("navigation", { name: "Settings" }).waitFor()
    await page.locator("main").getByRole("button").locator("visible=true").first().waitFor({ timeout: 40_000 })
    check(`settings${path || "/general"} is not the not-found page`, (await page.getByText("Page not found").count()) === 0)
    if (path === "/branding") await shot(page, "04-branding-desktop")
    if (path === "/billing") await shot(page, "05-billing-desktop")
  })
}

await step("dark mode applies", page, async () => {
  await page.goto(`${BASE}/dashboard`)
  await page.getByRole("button", { name: "Change theme" }).click()
  await page.getByRole("menuitem", { name: "Dark" }).click()
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"))
  await shot(page, "06-dashboard-dark")
  await page.getByRole("button", { name: "Change theme" }).click()
  await page.getByRole("menuitem", { name: "Light" }).click()
})

// ------------------------------------------------------------------ rep ----
const rep = await signIn(browser, "rep", { width: 375, height: 812 })
const mobile = rep.page

await step("rep on a phone: drawer navigation, no Settings", mobile, async () => {
  await shot(mobile, "07-dashboard-mobile")
  await mobile.getByRole("button", { name: "Open navigation" }).click()
  const drawer = mobile.getByRole("dialog")
  await drawer.getByRole("link", { name: "Contacts" }).waitFor()
  check("rep has no Settings link", (await drawer.getByRole("link", { name: "Settings" }).count()) === 0)
  await drawer.getByRole("link", { name: "Deals" }).click()
  await mobile.waitForURL("**/deals")
  await mobile.getByRole("link", { name: "Initech team plan" }).locator("visible=true").first().waitFor()
  await shot(mobile, "08-kanban-mobile")
})

await step("rep cannot see the owner's new deal or contact", mobile, async () => {
  check("owner's deal is not on the rep's board", (await mobile.getByRole("link", { name: DEAL }).count()) === 0)
  if (dealUrl) {
    await mobile.goto(dealUrl)
    await mobile.getByText("Page not found").locator("visible=true").first().waitFor({ timeout: 40_000 })
  }
  await mobile.goto(`${BASE}/contacts`)
  await mobile.getByText("4 contacts").locator("visible=true").first().waitFor()
  await shot(mobile, "09-contacts-mobile")
  await mobile.goto(`${BASE}/settings/team`)
  await mobile.getByText("Page not found").locator("visible=true").first().waitFor({ timeout: 40_000 })
})

await step("no horizontal overflow at 375px", mobile, async () => {
  for (const path of ["/dashboard", "/contacts", "/companies", "/tasks"]) {
    await mobile.goto(`${BASE}${path}`)
    await mobile.waitForTimeout(1200)
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(`${path} fits the viewport`, overflow <= 1, `overflow ${overflow}px`)
  }
})

// -------------------------------------------------------------- cleanup ----
const remove = async (listPath, name) => {
  await page.goto(`${BASE}${listPath}`)
  const link = page.getByRole("link", { name }).first()
  if (!(await link.count())) return
  await link.click()
  await page.getByRole("button", { name: "Delete" }).locator("visible=true").first().click()
  await page.getByRole("alertdialog").getByRole("button", { name: /Delete/ }).click()
  await page.waitForURL(`**${listPath}`, { timeout: 40_000 })
}
await step("cleanup: delete what the test created", page, async () => {
  await remove("/deals", DEAL)
  await remove("/contacts", `${CONTACT.first} ${CONTACT.last}`)
  await remove("/companies", COMPANY)
  await page.goto(`${BASE}/tasks?filter=completed`)
  const row = visible(page.getByRole("button", { name: new RegExp(`Delete.*${TASK}`) }))
  if (await row.count()) {
    await row.click()
    await page.getByRole("alertdialog").getByRole("button", { name: /Delete/ }).click()
    await visible(page.getByText(TASK)).waitFor({ state: "hidden", timeout: 40_000 })
  }
})

const problems = [...owner.problems, ...rep.problems]
check("no page errors, console errors or 5xx responses", problems.length === 0, problems.slice(0, 5).join(" || "))

await browser.close()
console.log(failureCount() ? `\n${failureCount()} check(s) FAILED` : "\nAll smoke checks passed.")
process.exit(failureCount() ? 1 : 0)
