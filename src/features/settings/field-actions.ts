"use server"

import { z } from "zod"
import type { CustomFieldDef } from "@/db/schema"
import { ActionError, runTenantAction } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import {
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_TYPES,
  MAX_FIELD_OPTIONS,
  addCustomField,
  removeCustomField,
  updateCustomField,
  type CustomFieldEntity,
  type FieldResult,
} from "./custom-fields"
import { mutateTenant, refreshTenant } from "./tenant-row"

const entitySchema = z.enum(CUSTOM_FIELD_ENTITIES)
const labelSchema = z.string().trim().min(1, "Enter a label.").max(60, "Keep the label under 60 characters.")
const optionsSchema = z.array(z.string().max(80)).max(MAX_FIELD_OPTIONS * 2).optional()

/** Applies a pure change to one entity's definitions and saves the result. */
async function changeFields(
  ctx: TenantContext,
  entity: CustomFieldEntity,
  change: (defs: CustomFieldDef[]) => FieldResult
) {
  const { after } = await mutateTenant(ctx, (row) => {
    const result = change(row.settings.customFields?.[entity] ?? [])
    if (!result.ok) throw new ActionError(result.error)
    return {
      patch: {
        settings: {
          ...row.settings,
          customFields: { ...row.settings.customFields, [entity]: result.defs },
        },
      },
    }
  })
  refreshTenant(after)
}

export async function addCustomFieldAction(raw: unknown) {
  return runTenantAction(
    {
      schema: z.object({
        entity: entitySchema,
        label: labelSchema,
        type: z.enum(CUSTOM_FIELD_TYPES),
        options: optionsSchema,
      }),
      raw,
      permission: "settings.manage",
    },
    ({ entity, ...input }, ctx) => changeFields(ctx, entity, (defs) => addCustomField(defs, input))
  )
}

export async function updateCustomFieldAction(raw: unknown) {
  return runTenantAction(
    {
      schema: z.object({
        entity: entitySchema,
        key: z.string().min(1).max(60),
        label: labelSchema,
        options: optionsSchema,
      }),
      raw,
      permission: "settings.manage",
    },
    ({ entity, key, ...input }, ctx) =>
      changeFields(ctx, entity, (defs) => updateCustomField(defs, key, input))
  )
}

export async function removeCustomFieldAction(raw: unknown) {
  return runTenantAction(
    {
      schema: z.object({ entity: entitySchema, key: z.string().min(1).max(60) }),
      raw,
      permission: "settings.manage",
    },
    ({ entity, key }, ctx) => changeFields(ctx, entity, (defs) => removeCustomField(defs, key))
  )
}
