import {
  bigint,
  check,
  customType,
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export type TenantBranding = {
  logoKey?: string
  logoUrl?: string
  faviconKey?: string
  faviconUrl?: string
  primaryColor?: string
  secondaryColor?: string
  accentColor?: string
}

export type PlanId = "starter" | "pro" | "agency"

export type TenantSubscription = {
  plan?: PlanId
  status?: string
  /** ISO time the paid period ends. Absent for trials and admin-set plans. */
  currentPeriodEnd?: string
  /** The Razorpay order whose payment bought the current period. */
  razorpayOrderId?: string
  razorpayPaymentId?: string
  /** An order that was created for Checkout and is not confirmed yet. */
  pendingOrderId?: string
}

export type CustomFieldDef = {
  key: string
  label: string
  type: "text" | "number" | "date" | "select"
  options?: string[]
}

export type TenantSettings = {
  /** "own": reps only see records they own. "all": reps see every record. */
  repVisibility?: "own" | "all"
  customFields?: {
    contact?: CustomFieldDef[]
    company?: CustomFieldDef[]
  }
  email?: {
    senderName?: string
    replyTo?: string
    footerText?: string
  }
  domain?: {
    verified?: boolean
    checkedAt?: string
  }
  ai?: {
    /** Defaults to on; false turns off all AI features for this company. */
    enabled?: boolean
  }
  import?: {
    /** ISO 3166-1 alpha-2 country used to normalize imported phone numbers. */
    defaultCountry?: string
  }
}

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector"
  },
})

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}

export const memberRole = pgEnum("member_role", [
  "owner",
  "admin",
  "manager",
  "rep",
])

export const activityType = pgEnum("activity_type", [
  "note",
  "call",
  "email",
  "meeting",
  "task",
  "system",
])

/** "won"/"lost" stages close a deal; analytics key off this, not the stage name. */
export const stageKind = pgEnum("stage_kind", ["open", "won", "lost"])

export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    customDomain: text("custom_domain"),
    branding: jsonb("branding")
      .$type<TenantBranding>()
      .notNull()
      .default({}),
    subscription: jsonb("subscription")
      .$type<TenantSubscription>()
      .notNull()
      .default({}),
    settings: jsonb("settings").$type<TenantSettings>().notNull().default({}),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("tenants_slug_unique").on(table.slug),
    uniqueIndex("tenants_custom_domain_unique").on(table.customDomain),
  ]
)

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
    name: text("name"),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text("image"),
    ...timestamps,
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)]
)

// --- Better Auth tables (drizzle adapter, usePlural: true) ----------------

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("sessions_token_unique").on(table.token),
    index("sessions_user_idx").on(table.userId),
  ]
)

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (table) => [index("accounts_user_idx").on(table.userId)]
)

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)]
)

export const rateLimits = pgTable(
  "rate_limits",
  {
    id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
    key: text("key").notNull(),
    count: integer("count").notNull(),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
  },
  (table) => [uniqueIndex("rate_limits_key_unique").on(table.key)]
)

// --- Tenancy --------------------------------------------------------------

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: memberRole("role").notNull().default("rep"),
    /** SHA-256 of the signed token; the token itself is only ever emailed. */
    tokenHash: text("token_hash").notNull(),
    invitedBy: text("invited_by").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("invitations_token_hash_unique").on(table.tokenHash),
    index("invitations_tenant_created_idx").on(
      table.tenantId,
      table.createdAt.desc()
    ),
  ]
)

export const tenantMembers = pgTable(
  "tenant_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("rep"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("tenant_members_tenant_user_unique").on(
      table.tenantId,
      table.userId
    ),
    index("tenant_members_user_idx").on(table.userId),
  ]
)

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    domain: text("domain"),
    industry: text("industry"),
    customFields: jsonb("custom_fields")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    search: tsvector("search").generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(domain, '') || ' ' || coalesce(industry, ''))`
    ),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("companies_id_tenant_unique").on(table.id, table.tenantId),
    index("companies_search_idx").using("gin", table.search),
    index("companies_tenant_created_idx").on(
      table.tenantId,
      table.createdAt.desc()
    ),
  ]
)

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    ownerId: text("owner_id").references(() => users.id, {
      onDelete: "set null",
    }),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    customFields: jsonb("custom_fields")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    search: tsvector("search").generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(first_name, '') || ' ' || coalesce(last_name, '') || ' ' || coalesce(email, '') || ' ' || coalesce(phone, ''))`
    ),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("contacts_id_tenant_unique").on(table.id, table.tenantId),
    index("contacts_search_idx").using("gin", table.search),
    index("contacts_tenant_email_idx").on(table.tenantId, table.email),
    // Duplicate scan matches emails case-insensitively.
    index("contacts_tenant_email_lower_idx").on(
      table.tenantId,
      sql`lower(${table.email})`
    ),
    index("contacts_tenant_created_idx").on(
      table.tenantId,
      table.createdAt.desc()
    ),
    index("contacts_owner_idx").on(table.ownerId),
    foreignKey({
      columns: [table.companyId, table.tenantId],
      foreignColumns: [companies.id, companies.tenantId],
      name: "contacts_company_tenant_fk",
    }),
  ]
)

export const pipelineStages = pgTable(
  "pipeline_stages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    color: text("color").notNull().default("#64748b"),
    probability: integer("probability").notNull().default(0),
    kind: stageKind("kind").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("pipeline_stages_id_tenant_unique").on(table.id, table.tenantId),
    index("pipeline_stages_tenant_position_idx").on(
      table.tenantId,
      table.position
    ),
  ]
)

export const deals = pgTable(
  "deals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    stageId: uuid("stage_id")
      .notNull()
      .references(() => pipelineStages.id, { onDelete: "restrict" }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    ownerId: text("owner_id").references(() => users.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    value: numeric("value", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    currency: text("currency").notNull().default("USD"),
    expectedCloseDate: date("expected_close_date"),
    probability: integer("probability").notNull().default(0),
    position: integer("position").notNull().default(0),
    /** Set when the deal enters a won/lost stage, cleared if it is reopened. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    search: tsvector("search").generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(title, ''))`
    ),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("deals_id_tenant_unique").on(table.id, table.tenantId),
    index("deals_search_idx").using("gin", table.search),
    index("deals_tenant_stage_idx").on(table.tenantId, table.stageId),
    index("deals_tenant_created_idx").on(
      table.tenantId,
      table.createdAt.desc()
    ),
    index("deals_tenant_close_date_idx").on(
      table.tenantId,
      table.expectedCloseDate
    ),
    index("deals_owner_idx").on(table.ownerId),
    foreignKey({
      columns: [table.stageId, table.tenantId],
      foreignColumns: [pipelineStages.id, pipelineStages.tenantId],
      name: "deals_stage_tenant_fk",
    }),
    foreignKey({
      columns: [table.contactId, table.tenantId],
      foreignColumns: [contacts.id, contacts.tenantId],
      name: "deals_contact_tenant_fk",
    }),
    foreignKey({
      columns: [table.companyId, table.tenantId],
      foreignColumns: [companies.id, companies.tenantId],
      name: "deals_company_tenant_fk",
    }),
  ]
)

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    dealId: uuid("deal_id").references(() => deals.id, {
      onDelete: "set null",
    }),
    userId: text("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Who a task is assigned to. Null for non-task activities. */
    assigneeId: text("assignee_id").references(() => users.id, {
      onDelete: "set null",
    }),
    type: activityType("type").notNull(),
    content: text("content").notNull(),
    /** Structured detail for audit-log ("system") entries. */
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    dueDate: timestamp("due_date", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("activities_tenant_created_idx").on(
      table.tenantId,
      table.createdAt.desc()
    ),
    index("activities_tenant_due_idx").on(table.tenantId, table.dueDate),
    index("activities_contact_idx").on(table.contactId),
    index("activities_deal_idx").on(table.dealId),
    index("activities_assignee_idx").on(table.assigneeId),
    foreignKey({
      columns: [table.contactId, table.tenantId],
      foreignColumns: [contacts.id, contacts.tenantId],
      name: "activities_contact_tenant_fk",
    }),
    foreignKey({
      columns: [table.dealId, table.tenantId],
      foreignColumns: [deals.id, deals.tenantId],
      name: "activities_deal_tenant_fk",
    }),
  ]
)

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    dealId: uuid("deal_id").references(() => deals.id, {
      onDelete: "cascade",
    }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "cascade",
    }),
    uploadedBy: text("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    storageKey: text("storage_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("attachments_tenant_created_idx").on(
      table.tenantId,
      table.createdAt.desc()
    ),
    uniqueIndex("attachments_storage_key_unique").on(table.storageKey),
    foreignKey({
      columns: [table.dealId, table.tenantId],
      foreignColumns: [deals.id, deals.tenantId],
      name: "attachments_deal_tenant_fk",
    }),
    foreignKey({
      columns: [table.contactId, table.tenantId],
      foreignColumns: [contacts.id, contacts.tenantId],
      name: "attachments_contact_tenant_fk",
    }),
  ]
)

// --- Data quality ---------------------------------------------------------

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    // "VIP" and "vip" are the same tag.
    uniqueIndex("tags_tenant_name_lower_unique").on(
      table.tenantId,
      sql`lower(${table.name})`
    ),
    uniqueIndex("tags_id_tenant_unique").on(table.id, table.tenantId),
  ]
)

export const contactTags = pgTable(
  "contact_tags",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    tagId: uuid("tag_id").notNull(),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.contactId, table.tagId] }),
    index("contact_tags_tenant_tag_idx").on(table.tenantId, table.tagId),
    foreignKey({
      columns: [table.contactId, table.tenantId],
      foreignColumns: [contacts.id, contacts.tenantId],
      name: "contact_tags_contact_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.tagId, table.tenantId],
      foreignColumns: [tags.id, tags.tenantId],
      name: "contact_tags_tag_tenant_fk",
    }).onDelete("cascade"),
  ]
)

/** A contact pair someone marked "not a duplicate". Stored with contact_a < contact_b. */
export const duplicateDismissals = pgTable(
  "duplicate_dismissals",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    contactA: uuid("contact_a").notNull(),
    contactB: uuid("contact_b").notNull(),
    dismissedBy: text("dismissed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tenantId, table.contactA, table.contactB] }),
    check(
      "duplicate_dismissals_ordered_pair",
      sql`${table.contactA} < ${table.contactB}`
    ),
    foreignKey({
      columns: [table.contactA, table.tenantId],
      foreignColumns: [contacts.id, contacts.tenantId],
      name: "duplicate_dismissals_contact_a_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.contactB, table.tenantId],
      foreignColumns: [contacts.id, contacts.tenantId],
      name: "duplicate_dismissals_contact_b_tenant_fk",
    }).onDelete("cascade"),
  ]
)
