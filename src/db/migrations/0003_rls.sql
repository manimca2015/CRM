-- Row-Level Security.
--
-- The connection role (neondb_owner) has BYPASSRLS, so tenant-scoped queries
-- run as the unprivileged `crm_app` role instead: `withTenantDb()` opens a
-- transaction, does `SET LOCAL ROLE crm_app`, and sets `app.tenant_id`,
-- `app.user_id` and `app.scope`. Every policy below keys off those settings,
-- so a query that forgets its tenant filter still cannot cross tenants.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crm_app') THEN
    CREATE ROLE crm_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
GRANT crm_app TO CURRENT_USER;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  companies, contacts, pipeline_stages, deals, activities, attachments,
  tenant_members, invitations
TO crm_app;
--> statement-breakpoint
GRANT SELECT, UPDATE ON tenants TO crm_app;
--> statement-breakpoint
-- Only the columns needed to show who owns / did something. No auth tables.
GRANT SELECT (id, name, email, image) ON users TO crm_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_tenant_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_id() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_sees_all() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT coalesce(current_setting('app.scope', true), '') = 'all' $$;
--> statement-breakpoint
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE tenant_members ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE pipeline_stages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON tenants
  USING (id = app_tenant_id()) WITH CHECK (id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON tenant_members
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON invitations
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON companies
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON pipeline_stages
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
-- Contacts and deals: reps (scope 'own') only reach records they own.
CREATE POLICY tenant_owner_isolation ON contacts
  USING (tenant_id = app_tenant_id() AND (app_sees_all() OR owner_id = app_user_id()))
  WITH CHECK (tenant_id = app_tenant_id() AND (app_sees_all() OR owner_id = app_user_id()));
--> statement-breakpoint
CREATE POLICY tenant_owner_isolation ON deals
  USING (tenant_id = app_tenant_id() AND (app_sees_all() OR owner_id = app_user_id()))
  WITH CHECK (tenant_id = app_tenant_id() AND (app_sees_all() OR owner_id = app_user_id()));
--> statement-breakpoint
-- Activities and attachments follow the record they hang off. The subqueries
-- are themselves filtered by the contacts/deals policies above.
CREATE POLICY tenant_record_isolation ON activities
  USING (
    tenant_id = app_tenant_id() AND (
      app_sees_all()
      OR user_id = app_user_id()
      OR assignee_id = app_user_id()
      OR deal_id IN (SELECT id FROM deals)
      OR contact_id IN (SELECT id FROM contacts)
    )
  )
  WITH CHECK (
    tenant_id = app_tenant_id() AND (
      app_sees_all()
      OR user_id = app_user_id()
      OR assignee_id = app_user_id()
      OR deal_id IN (SELECT id FROM deals)
      OR contact_id IN (SELECT id FROM contacts)
    )
  );
--> statement-breakpoint
CREATE POLICY tenant_record_isolation ON attachments
  USING (
    tenant_id = app_tenant_id() AND (
      app_sees_all()
      OR uploaded_by = app_user_id()
      OR deal_id IN (SELECT id FROM deals)
      OR contact_id IN (SELECT id FROM contacts)
    )
  )
  WITH CHECK (
    tenant_id = app_tenant_id() AND (
      app_sees_all()
      OR uploaded_by = app_user_id()
      OR deal_id IN (SELECT id FROM deals)
      OR contact_id IN (SELECT id FROM contacts)
    )
  );
