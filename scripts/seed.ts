// Seeds a demo workspace for local development and staging branches.
//
//   npm run db:seed              create "demo-org" if it does not exist
//   npm run db:seed -- --reset   delete "demo-org" (and its data) and recreate it
//
// Three accounts are created, one per kind of access:
//   owner@demo.test (Owner), manager@demo.test (Manager), rep@demo.test (Sales rep)
// The password comes from SEED_PASSWORD, or is generated and printed once.

import { randomBytes } from "node:crypto"
import { hashPassword } from "better-auth/crypto"
import { eq, inArray } from "drizzle-orm"
import {
  accounts,
  activities,
  companies,
  contacts,
  deals,
  pipelineStages,
  tenantMembers,
  tenants,
  users,
} from "../src/db/schema"
import { db } from "../src/lib/db"
import { createTenantWithOwner } from "../src/lib/provision"

const SLUG = "demo-org"
const reset = process.argv.includes("--reset")
const password = process.env.SEED_PASSWORD || randomBytes(9).toString("base64url")

const people = [
  { email: "owner@demo.test", name: "Olivia Owner", role: "owner" },
  { email: "manager@demo.test", name: "Marcus Manager", role: "manager" },
  { email: "rep@demo.test", name: "Riya Rep", role: "rep" },
] as const

async function ensureUser(email: string, name: string) {
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1)
  if (existing) return existing.id

  const id = crypto.randomUUID()
  await db.insert(users).values({ id, email, name, emailVerified: true })
  await db.insert(accounts).values({
    id: crypto.randomUUID(),
    userId: id,
    accountId: id,
    providerId: "credential",
    password: await hashPassword(password),
  })
  return id
}

const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000)
const isoDate = (date: Date) => date.toISOString().slice(0, 10)

async function main() {
  const [existing] = await db.select().from(tenants).where(eq(tenants.slug, SLUG)).limit(1)
  if (existing && !reset) {
    console.log(`Workspace "${SLUG}" already exists. Use --reset to recreate it.`)
    return
  }
  if (existing) {
    await db.delete(tenants).where(eq(tenants.id, existing.id))
    await db.delete(users).where(inArray(users.email, people.map((p) => p.email)))
    console.log(`Deleted existing "${SLUG}" workspace and demo users.`)
  }

  const [ownerId, managerId, repId] = await Promise.all(
    people.map((p) => ensureUser(p.email, p.name))
  )

  const tenant = await createTenantWithOwner({
    name: "Demo Org",
    slug: SLUG,
    ownerId,
    plan: "pro",
  })
  await db
    .update(tenants)
    .set({
      branding: { primaryColor: "#4f46e5", secondaryColor: "#0ea5e9", accentColor: "#f97316" },
      settings: {
        repVisibility: "own",
        customFields: {
          contact: [
            { key: "lead_source", label: "Lead source", type: "select", options: ["Website", "Referral", "Event", "Outbound"] },
            { key: "linkedin", label: "LinkedIn", type: "text" },
          ],
          company: [{ key: "employees", label: "Employees", type: "number" }],
        },
      },
    })
    .where(eq(tenants.id, tenant.id))

  await db.insert(tenantMembers).values([
    { tenantId: tenant.id, userId: managerId, role: "manager" },
    { tenantId: tenant.id, userId: repId, role: "rep" },
  ])

  const tenantId = tenant.id
  const companyRows = await db
    .insert(companies)
    .values(
      [
        ["Northwind Traders", "northwind.example", "Wholesale", 240],
        ["Globex", "globex.example", "Manufacturing", 1200],
        ["Initech", "initech.example", "Software", 85],
        ["Umbrella Health", "umbrellahealth.example", "Healthcare", 430],
        ["Stark Logistics", "starklogistics.example", "Logistics", 60],
      ].map(([name, domain, industry, employees]) => ({
        tenantId,
        name: name as string,
        domain: domain as string,
        industry: industry as string,
        customFields: { employees },
      }))
    )
    .returning()

  const owners = [ownerId, managerId, repId]
  const sources = ["Website", "Referral", "Event", "Outbound"]
  const names = [
    ["Ava", "Thompson"], ["Liam", "Nguyen"], ["Sofia", "Martinez"], ["Noah", "Patel"],
    ["Emma", "Kowalski"], ["Lucas", "Okafor"], ["Mia", "Rossi"], ["Ethan", "Kim"],
    ["Zoe", "Andersson"], ["Mateo", "Silva"], ["Chloe", "Dubois"], ["Arjun", "Mehta"],
  ]
  const contactRows = await db
    .insert(contacts)
    .values(
      names.map(([firstName, lastName], i) => {
        const company = companyRows[i % companyRows.length]
        return {
          tenantId,
          companyId: company.id,
          ownerId: owners[i % owners.length],
          firstName,
          lastName,
          email: `${firstName}.${lastName}@${company.domain}`.toLowerCase(),
          phone: `+1 555 01${String(i).padStart(2, "0")}`,
          customFields: { lead_source: sources[i % sources.length] },
          createdAt: daysFromNow(-(names.length - i) * 3),
        }
      })
    )
    .returning()

  const stages = await db
    .select()
    .from(pipelineStages)
    .where(eq(pipelineStages.tenantId, tenantId))
    .orderBy(pipelineStages.position)
  const stage = (name: string) => stages.find((s) => s.name === name)!

  const dealSeed: Array<[string, string, number, number, number]> = [
    // title, stage, value, contact index, age in days
    ["Northwind annual contract", "Negotiation", 48000, 0, 30],
    ["Globex plant rollout", "Proposal", 125000, 1, 21],
    ["Initech team plan", "Qualified", 9600, 2, 12],
    ["Umbrella Health pilot", "New", 15000, 3, 4],
    ["Stark Logistics onboarding", "New", 7200, 4, 2],
    ["Northwind add-on seats", "Won", 12000, 5, 45],
    ["Globex support renewal", "Won", 36000, 6, 70],
    ["Initech migration", "Lost", 22000, 7, 55],
    ["Umbrella analytics upsell", "Proposal", 30000, 8, 16],
    ["Stark route optimizer", "Qualified", 18500, 9, 9],
    ["Northwind training package", "Won", 5400, 10, 20],
    ["Globex integration work", "Negotiation", 64000, 11, 26],
  ]
  const positions = new Map<string, number>()
  const dealRows = await db
    .insert(deals)
    .values(
      dealSeed.map(([title, stageName, value, contactIndex, age]) => {
        const s = stage(stageName)
        const contact = contactRows[contactIndex]
        const position = positions.get(s.id) ?? 0
        positions.set(s.id, position + 1)
        const closed = s.kind !== "open"
        return {
          tenantId,
          stageId: s.id,
          contactId: contact.id,
          companyId: contact.companyId,
          ownerId: contact.ownerId,
          title,
          value: value.toFixed(2),
          probability: s.probability,
          position,
          expectedCloseDate: isoDate(daysFromNow(closed ? -Math.floor(age / 3) : 30 - age)),
          closedAt: closed ? daysFromNow(-Math.floor(age / 3)) : null,
          createdAt: daysFromNow(-age),
        }
      })
    )
    .returning()

  await db.insert(activities).values([
    ...dealRows.slice(0, 6).map((deal, i) => ({
      tenantId,
      dealId: deal.id,
      contactId: deal.contactId,
      userId: deal.ownerId,
      type: (["call", "email", "meeting", "note"] as const)[i % 4],
      content: [
        "Intro call. Confirmed budget and timeline.",
        "Sent pricing and the security overview.",
        "Demo with the operations team. Strong interest in reporting.",
        "Champion is on leave next week; follow up after.",
      ][i % 4],
      createdAt: daysFromNow(-(i + 1)),
    })),
    ...dealRows.slice(0, 5).map((deal, i) => ({
      tenantId,
      dealId: deal.id,
      contactId: deal.contactId,
      userId: managerId,
      assigneeId: deal.ownerId,
      type: "task" as const,
      content: [
        "Send revised proposal",
        "Schedule technical review",
        "Confirm procurement contact",
        "Share onboarding plan",
        "Follow up on contract redlines",
      ][i],
      dueDate: daysFromNow(i - 1),
    })),
  ])

  console.log(`
Seeded workspace "${tenant.name}" (${SLUG}).

  Open:      http://${SLUG}.localhost:3000/login   (or http://localhost:3000/login?tenant=${SLUG})
  Accounts:  ${people.map((p) => `${p.email} (${p.role})`).join(", ")}
  Password:  ${process.env.SEED_PASSWORD ? "(from SEED_PASSWORD)" : password}
`)
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
