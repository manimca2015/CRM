import { z } from "zod"

// Validation shared by the deal form (inline errors) and the Server Actions
// (the check that counts).

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "INR", "JPY", "SGD", "AED", "CHF"]

const MAX_VALUE = 999_999_999_999.99

function isRealDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const dealFields = {
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep the title under 200 characters."),
  value: z.coerce
    .number({ error: "Enter an amount." })
    .min(0, "The value can't be negative.")
    .max(MAX_VALUE, "That value is too large."),
  currency: z.string().regex(/^[A-Z]{3}$/, "Pick a currency."),
  stageId: z.uuid("Pick a stage."),
  expectedCloseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
    .refine(isRealDate, "Enter a valid date.")
    .nullable(),
  probability: z.coerce
    .number({ error: "Enter a number from 0 to 100." })
    .int("Use a whole number.")
    .min(0, "Enter a number from 0 to 100.")
    .max(100, "Enter a number from 0 to 100."),
  /** Only honoured for members with `records.assign`; null = unassigned. */
  ownerId: z.string().min(1).max(64).nullable().optional(),
}

export const createDealSchema = z.object({
  ...dealFields,
  contactId: z.uuid().nullable(),
  companyId: z.uuid().nullable(),
})

export const updateDealSchema = z.object({
  id: z.uuid(),
  ...dealFields,
  // Omitted = leave the link as it is. A rep may own a deal whose contact
  // they cannot see; saving the form must not silently unlink it.
  contactId: z.uuid().nullable().optional(),
  companyId: z.uuid().nullable().optional(),
})

export const moveDealSchema = z.object({
  dealId: z.uuid(),
  toStageId: z.uuid(),
  /** Index in the target column after the move. Out-of-range values are clamped. */
  toIndex: z.number().int(),
})

export const deleteDealSchema = z.object({ id: z.uuid() })

export type CreateDealInput = z.input<typeof createDealSchema>
export type UpdateDealInput = z.input<typeof updateDealSchema>
