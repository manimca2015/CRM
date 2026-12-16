// Proves tenant isolation against the real database. Run after seeding:
//
//   npm run db:verify-rls
//
// Creates a second throwaway tenant, then checks that queries bound to one
// tenant (via withTenantDb, i.e. the `crm_app` role + RLS) cannot read or
// write the other's rows even when the query itself has NO tenant filter,
// and that a rep only reaches records they own. Exits non-zero on any leak.

import { and, eq, ne, sql } from "drizzle-orm"
import {
  companies,
  contacts,
  contactTags,
  deals,
  duplicateDismissals,
  tags,
  tenantMembers,
  tenants,
  users,
} from "../src/db/schema"
import { db, withTenantDb } from "../src/lib/db"
import { createTenantWithOwner } from "../src/lib/provision"

let failures = 0
function check(name: string, pass: boolean, detail = "") {
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`)
  if (!pass) failures++
}

async function rejects(fn: () => Promise<unknown>) {
  try {
    await fn()
    return false
  } catch {
    return true
  }
}

async function main() {
  const [demo] = await db.select().from(tenants).where(eq(tenants.slug, "demo-org")).limit(1)
  if (!demo) throw new Error('Seed first: workspace "demo-org" not found.')
  const members = await db
    .select({ userId: tenantMembers.userId, role: tenantMembers.role })
    .from(tenantMembers)
    .where(eq(tenantMembers.tenantId, demo.id))
  const owner = members.find((m) => m.role === "owner")!
  const rep = members.find((m) => m.role === "rep")!

  // A second tenant with one company, owned by a throwaway user.
  const otherUserId = crypto.randomUUID()
  await db.insert(users).values({ id: otherUserId, email: `rls-${otherUserId}@demo.test`, name: "RLS Check" })
  const other = await createTenantWithOwner({
    name: "RLS Check",
    slug: `rls-check-${otherUserId.slice(0, 8)}`,
    ownerId: otherUserId,
  })
  const [otherCompany] = await db
    .insert(companies)
    .values({ tenantId: other.id, name: "Other Tenant Co" })
    .returning()
  // Two contacts, a tag on one and a dismissed pair, all in the other tenant.
  const otherContacts = await db
    .insert(contacts)
    .values([
      { tenantId: other.id, ownerId: otherUserId, firstName: "Other", lastName: "One" },
      { tenantId: other.id, ownerId: otherUserId, firstName: "Other", lastName: "Two" },
    ])
    .returning()
  const [otherTag] = await db
    .insert(tags)
    .values({ tenantId: other.id, name: "Other tenant tag" })
    .returning()
  await db
    .insert(contactTags)
    .values({ tenantId: other.id, contactId: otherContacts[0].id, tagId: otherTag.id })
  const [pairA, pairB] = otherContacts.map((c) => c.id).sort()
  await db
    .insert(duplicateDismissals)
    .values({ tenantId: other.id, contactA: pairA, contactB: pairB })

  // Rows seeded in the demo tenant for the rep-scope checks; removed in `finally`.
  let demoTagId: string | undefined
  let demoPair: [string, string] | undefined

  try {
    const asDemoOwner = { tenantId: demo.id, userId: owner.userId, scope: "all" as const }
    const asDemoRep = { tenantId: demo.id, userId: rep.userId, scope: "own" as const }

    // --- Cross-tenant reads, deliberately without a tenant filter ---
    const seen = await withTenantDb(asDemoOwner, (tx) => tx.select().from(companies))
    check("unfiltered SELECT returns only this tenant's rows",
      seen.length > 0 && seen.every((c) => c.tenantId === demo.id), `${seen.length} rows`)

    const byId = await withTenantDb(asDemoOwner, (tx) =>
      tx.select().from(companies).where(eq(companies.id, otherCompany.id)))
    check("another tenant's row is invisible even by primary key", byId.length === 0)

    const tenantRows = await withTenantDb(asDemoOwner, (tx) => tx.select().from(tenants))
    check("only the own tenant row is visible", tenantRows.length === 1 && tenantRows[0].id === demo.id)

    // --- Data quality tables ---
    const seenTags = await withTenantDb(asDemoOwner, (tx) => tx.select().from(tags))
    check("another tenant's tags are invisible",
      seenTags.every((t) => t.tenantId === demo.id) && !seenTags.some((t) => t.id === otherTag.id),
      `${seenTags.length} rows`)

    const seenContactTags = await withTenantDb(asDemoOwner, (tx) => tx.select().from(contactTags))
    check("another tenant's contact tags are invisible",
      seenContactTags.every((ct) => ct.tenantId === demo.id) &&
        !seenContactTags.some((ct) => ct.tagId === otherTag.id),
      `${seenContactTags.length} rows`)

    const seenDismissals = await withTenantDb(asDemoOwner, (tx) => tx.select().from(duplicateDismissals))
    check("another tenant's duplicate dismissals are invisible",
      seenDismissals.every((d) => d.tenantId === demo.id) &&
        !seenDismissals.some((d) => d.contactA === pairA && d.contactB === pairB),
      `${seenDismissals.length} rows`)

    // --- Cross-tenant writes ---
    const updated = await withTenantDb(asDemoOwner, (tx) =>
      tx.update(companies).set({ name: "hijacked" }).where(eq(companies.id, otherCompany.id)).returning())
    check("UPDATE of another tenant's row affects nothing", updated.length === 0)

    const deleted = await withTenantDb(asDemoOwner, (tx) =>
      tx.delete(companies).where(eq(companies.id, otherCompany.id)).returning())
    check("DELETE of another tenant's row affects nothing", deleted.length === 0)

    check("INSERT into another tenant is rejected",
      await rejects(() => withTenantDb(asDemoOwner, (tx) =>
        tx.insert(companies).values({ tenantId: other.id, name: "smuggled" }))))

    check("moving a row to another tenant is rejected",
      await rejects(() => withTenantDb(asDemoOwner, (tx) =>
        tx.update(companies).set({ tenantId: other.id }).where(eq(companies.tenantId, demo.id)))))

    check("INSERT of a contact tag for another tenant's contact is rejected",
      await rejects(() => withTenantDb(asDemoOwner, (tx) =>
        tx.insert(contactTags).values({ tenantId: other.id, contactId: otherContacts[1].id, tagId: otherTag.id }))))

    check("INSERT of a contact tag in this tenant pointing at another tenant's contact is rejected",
      await rejects(() => withTenantDb(asDemoOwner, (tx) =>
        tx.insert(contactTags).values({ tenantId: demo.id, contactId: otherContacts[1].id, tagId: otherTag.id }))))

    // --- The app role cannot reach auth tables or drop its restrictions ---
    check("app role cannot read sessions",
      await rejects(() => withTenantDb(asDemoOwner, (tx) => tx.execute(sql`select * from sessions limit 1`))))
    check("app role cannot read password hashes",
      await rejects(() => withTenantDb(asDemoOwner, (tx) => tx.execute(sql`select password from accounts limit 1`))))
    check("app role cannot disable RLS",
      await rejects(() => withTenantDb(asDemoOwner, (tx) =>
        tx.execute(sql`alter table companies disable row level security`))))

    // --- Rep scope ---
    const allContacts = await withTenantDb(asDemoOwner, (tx) => tx.select().from(contacts))
    const repContacts = await withTenantDb(asDemoRep, (tx) => tx.select().from(contacts))
    check("rep sees only contacts they own",
      repContacts.length > 0 && repContacts.length < allContacts.length &&
        repContacts.every((c) => c.ownerId === rep.userId),
      `${repContacts.length} of ${allContacts.length}`)

    const repDeals = await withTenantDb(asDemoRep, (tx) => tx.select().from(deals))
    check("rep sees only deals they own",
      repDeals.length > 0 && repDeals.every((d) => d.ownerId === rep.userId), `${repDeals.length} rows`)

    const foreignDeal = (await db.select().from(deals).where(eq(deals.tenantId, demo.id)))
      .find((d) => d.ownerId !== rep.userId)!
    const repEdit = await withTenantDb(asDemoRep, (tx) =>
      tx.update(deals).set({ title: "hijacked" }).where(eq(deals.id, foreignDeal.id)).returning())
    check("rep cannot edit a colleague's deal", repEdit.length === 0)

    check("rep cannot reassign their own deal to someone else",
      await rejects(() => withTenantDb(asDemoRep, (tx) =>
        tx.update(deals).set({ ownerId: owner.userId }).where(eq(deals.id, repDeals[0].id)))))

    // Tag and dismissal on demo contacts the rep does NOT own (seeded as the DB owner, removed in finally).
    const foreignContacts = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.tenantId, demo.id), ne(contacts.ownerId, rep.userId)))
      .orderBy(contacts.id)
      .limit(2)
    if (foreignContacts.length < 2) throw new Error("Seed needs two demo contacts the rep does not own.")
    const [foreignTag] = await db
      .insert(tags)
      .values({ tenantId: demo.id, name: `rls-check-${otherUserId.slice(0, 8)}` })
      .returning()
    demoTagId = foreignTag.id
    await db
      .insert(contactTags)
      .values({ tenantId: demo.id, contactId: foreignContacts[0].id, tagId: foreignTag.id })
    const pair = [foreignContacts[0].id, foreignContacts[1].id].sort() as [string, string]
    const isPair = and(
      eq(duplicateDismissals.tenantId, demo.id),
      eq(duplicateDismissals.contactA, pair[0]),
      eq(duplicateDismissals.contactB, pair[1])
    )
    // The pair may already be dismissed in real demo data: reuse it for the checks,
    // but only remember (and later delete) the row if this run inserted it.
    const insertedDismissal = await db
      .insert(duplicateDismissals)
      .values({ tenantId: demo.id, contactA: pair[0], contactB: pair[1] })
      .onConflictDoNothing()
      .returning()
    if (insertedDismissal.length === 1) demoPair = pair

    const ownerSeesTag = await withTenantDb(asDemoOwner, (tx) =>
      tx.select().from(contactTags).where(eq(contactTags.tagId, foreignTag.id)))
    check("control: the owner sees the seeded contact tag", ownerSeesTag.length === 1)
    const repSeesTag = await withTenantDb(asDemoRep, (tx) =>
      tx.select().from(contactTags).where(eq(contactTags.tagId, foreignTag.id)))
    check("rep cannot see contact tags on contacts they do not own", repSeesTag.length === 0)

    const ownerSeesDismissal = await withTenantDb(asDemoOwner, (tx) =>
      tx.select().from(duplicateDismissals).where(isPair))
    check("control: the owner sees the seeded duplicate dismissal", ownerSeesDismissal.length === 1)
    const repSeesDismissal = await withTenantDb(asDemoRep, (tx) =>
      tx.select().from(duplicateDismissals).where(isPair))
    check("rep cannot see duplicate dismissals for contacts they do not own", repSeesDismissal.length === 0)

    // --- Plan-limit counters are tenant-wide even for a rep, and never cross tenants ---
    const usage = async (scope: { tenantId: string; userId: string; scope: "all" | "own" }) =>
      withTenantDb(scope, async (tx) => {
        const result = await tx.execute(
          sql`select app_tenant_contact_count()::int as contacts, app_tenant_storage_bytes()::int as bytes`
        )
        return result.rows[0] as { contacts: number; bytes: number }
      })
    const repUsage = await usage(asDemoRep)
    check("rep's plan-limit count covers the whole workspace",
      repUsage.contacts === allContacts.length, `${repUsage.contacts} contacts`)
    const otherUsage = await usage({ tenantId: other.id, userId: otherUserId, scope: "all" })
    check("usage counters do not include another tenant's rows",
      otherUsage.contacts === otherContacts.length, `${otherUsage.contacts} contacts`)

    // --- No tenant bound at all ---
    const unbound = await db.transaction(async (tx) => {
      await tx.execute(sql`set local role crm_app`)
      return tx.select().from(companies)
    })
    check("with no tenant bound, nothing is visible", unbound.length === 0)
  } finally {
    if (demoPair) {
      // Exactly the row this run inserted, never other dismissals sharing a contact.
      await db
        .delete(duplicateDismissals)
        .where(
          and(
            eq(duplicateDismissals.tenantId, demo.id),
            eq(duplicateDismissals.contactA, demoPair[0]),
            eq(duplicateDismissals.contactB, demoPair[1])
          )
        )
    }
    if (demoTagId) await db.delete(tags).where(eq(tags.id, demoTagId)) // contact_tags rows cascade
    await db.delete(tenants).where(eq(tenants.id, other.id))
    await db.delete(users).where(eq(users.id, otherUserId))
  }

  console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll isolation checks passed.")
  process.exit(failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
