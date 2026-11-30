-- Plan limits are per tenant, but a sales rep's queries only see the rows that
-- rep owns (RLS scope "own"), so counting through RLS would under-count and let
-- a rep exceed the workspace's contact or storage limit. These functions run
-- with the owner's rights to return tenant-wide totals, and nothing else: only
-- a number, only for the tenant already bound to the session.

CREATE OR REPLACE FUNCTION app_tenant_contact_count() RETURNS bigint
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT count(*) FROM contacts WHERE tenant_id = app_tenant_id() $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_tenant_storage_bytes() RETURNS bigint
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT coalesce(sum(size_bytes), 0)::bigint FROM attachments WHERE tenant_id = app_tenant_id() $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_tenant_contact_count() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_tenant_storage_bytes() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_tenant_contact_count() TO crm_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_tenant_storage_bytes() TO crm_app;
