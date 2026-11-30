"use client"

import { Pencil, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useLayoutEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { useWorkspace } from "@/components/workspace-provider"
import { DealDialog, DeleteDealDialog, type DealFormOptions } from "./deal-dialog"
import type { DealRecord } from "./queries"

/** Edit / delete buttons on the deal page. */
export function DealActions({ deal, options }: { deal: DealRecord; options: DealFormOptions }) {
  const { can } = useWorkspace()
  const router = useRouter()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  // Next hides this page instead of unmounting it; don't come back to an open dialog.
  useLayoutEffect(
    () => () => {
      setEditOpen(false)
      setDeleteOpen(false)
    },
    []
  )

  return (
    <>
      <Button type="button" variant="outline" className="h-11 md:h-8" onClick={() => setEditOpen(true)}>
        <Pencil /> Edit
      </Button>
      {can("records.delete") && (
        <Button
          type="button"
          variant="destructive"
          className="h-11 md:h-8"
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2 /> Delete
        </Button>
      )}
      <DealDialog open={editOpen} onOpenChange={setEditOpen} deal={deal} options={options} />
      <DeleteDealDialog
        deal={deleteOpen ? deal : null}
        onOpenChange={setDeleteOpen}
        onDeleted={() => router.replace("/deals")}
      />
    </>
  )
}
