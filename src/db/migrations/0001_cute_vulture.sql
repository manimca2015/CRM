CREATE UNIQUE INDEX "companies_id_tenant_unique" ON "companies" USING btree ("id","tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contacts_id_tenant_unique" ON "contacts" USING btree ("id","tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deals_id_tenant_unique" ON "deals" USING btree ("id","tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pipeline_stages_id_tenant_unique" ON "pipeline_stages" USING btree ("id","tenant_id");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_contact_tenant_fk" FOREIGN KEY ("contact_id","tenant_id") REFERENCES "public"."contacts"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_deal_tenant_fk" FOREIGN KEY ("deal_id","tenant_id") REFERENCES "public"."deals"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_deal_tenant_fk" FOREIGN KEY ("deal_id","tenant_id") REFERENCES "public"."deals"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_contact_tenant_fk" FOREIGN KEY ("contact_id","tenant_id") REFERENCES "public"."contacts"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_company_tenant_fk" FOREIGN KEY ("company_id","tenant_id") REFERENCES "public"."companies"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_stage_tenant_fk" FOREIGN KEY ("stage_id","tenant_id") REFERENCES "public"."pipeline_stages"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_contact_tenant_fk" FOREIGN KEY ("contact_id","tenant_id") REFERENCES "public"."contacts"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_company_tenant_fk" FOREIGN KEY ("company_id","tenant_id") REFERENCES "public"."companies"("id","tenant_id") ON DELETE no action ON UPDATE no action;
