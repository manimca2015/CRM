import "server-only"

import { and, asc, count, eq } from "drizzle-orm"
import { deals, pipelineStages } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import type { StageKind } from "./stage-order"

export type StageRow = {
  id: string
  name: string
  color: string
  probability: number
  kind: StageKind
  /** Deals currently in the stage; a stage can only be deleted when this is 0. */
  dealCount: number
}

/** Pipeline stages in order with their deal counts. Needs an "all" scope (admins have it). */
export async function listStagesWithCounts(ctx: TenantContext): Promise<StageRow[]> {
  return ctx.db((tx) =>
    tx
      .select({
        id: pipelineStages.id,
        name: pipelineStages.name,
        color: pipelineStages.color,
        probability: pipelineStages.probability,
        kind: pipelineStages.kind,
        dealCount: count(deals.id),
      })
      .from(pipelineStages)
      .leftJoin(
        deals,
        and(eq(deals.stageId, pipelineStages.id), eq(deals.tenantId, ctx.tenant.id))
      )
      .where(eq(pipelineStages.tenantId, ctx.tenant.id))
      .groupBy(pipelineStages.id)
      .orderBy(asc(pipelineStages.position), asc(pipelineStages.createdAt))
  )
}
