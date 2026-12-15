CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contacts_full_name_trgm_idx ON contacts
  USING gin ((lower(first_name || ' ' || last_name)) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contacts_tenant_phone_key_idx ON contacts
  (tenant_id, right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10));
