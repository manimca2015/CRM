CREATE TABLE "contact_tags" (
	"tenant_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_tags_contact_id_tag_id_pk" PRIMARY KEY("contact_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "duplicate_dismissals" (
	"tenant_id" uuid NOT NULL,
	"contact_a" uuid NOT NULL,
	"contact_b" uuid NOT NULL,
	"dismissed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "duplicate_dismissals_tenant_id_contact_a_contact_b_pk" PRIMARY KEY("tenant_id","contact_a","contact_b"),
	CONSTRAINT "duplicate_dismissals_ordered_pair" CHECK ("duplicate_dismissals"."contact_a" < "duplicate_dismissals"."contact_b")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- The composite FK from contact_tags references tags(id, tenant_id), so this
-- unique index has to exist before it (drizzle-kit emits indexes last).
CREATE UNIQUE INDEX "tags_id_tenant_unique" ON "tags" USING btree ("id","tenant_id");--> statement-breakpoint
ALTER TABLE "contact_tags" ADD CONSTRAINT "contact_tags_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_tags" ADD CONSTRAINT "contact_tags_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_tags" ADD CONSTRAINT "contact_tags_contact_tenant_fk" FOREIGN KEY ("contact_id","tenant_id") REFERENCES "public"."contacts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_tags" ADD CONSTRAINT "contact_tags_tag_tenant_fk" FOREIGN KEY ("tag_id","tenant_id") REFERENCES "public"."tags"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_dismissed_by_users_id_fk" FOREIGN KEY ("dismissed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_contact_a_tenant_fk" FOREIGN KEY ("contact_a","tenant_id") REFERENCES "public"."contacts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_contact_b_tenant_fk" FOREIGN KEY ("contact_b","tenant_id") REFERENCES "public"."contacts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_tags_tenant_tag_idx" ON "contact_tags" USING btree ("tenant_id","tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_tenant_name_lower_unique" ON "tags" USING btree ("tenant_id",lower("name"));--> statement-breakpoint
CREATE INDEX "contacts_tenant_email_lower_idx" ON "contacts" USING btree ("tenant_id",lower("email"));--> statement-breakpoint
-- Row-Level Security, same pattern as 0003_rls.sql. Tag links and dismissals
-- follow the contacts they hang off; the subqueries are themselves filtered by
-- the contacts policy, so a rep only reaches rows for contacts they can see.
GRANT SELECT, INSERT, UPDATE, DELETE ON tags, contact_tags, duplicate_dismissals TO crm_app;
--> statement-breakpoint
ALTER TABLE tags ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE contact_tags ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE duplicate_dismissals ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON tags
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_record_isolation ON contact_tags
  USING (tenant_id = app_tenant_id() AND contact_id IN (SELECT id FROM contacts))
  WITH CHECK (tenant_id = app_tenant_id() AND contact_id IN (SELECT id FROM contacts));
--> statement-breakpoint
CREATE POLICY tenant_record_isolation ON duplicate_dismissals
  USING (
    tenant_id = app_tenant_id()
    AND contact_a IN (SELECT id FROM contacts)
    AND contact_b IN (SELECT id FROM contacts)
  )
  WITH CHECK (
    tenant_id = app_tenant_id()
    AND contact_a IN (SELECT id FROM contacts)
    AND contact_b IN (SELECT id FROM contacts)
  );