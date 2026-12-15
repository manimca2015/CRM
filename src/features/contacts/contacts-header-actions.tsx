"use client"

import { Download } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { useWorkspace } from "@/components/workspace-provider"
import { ImportContactsButton } from "@/features/csv/import-dialog"
import { NewContactButton } from "./contact-dialogs"
import { CONTROL_HEIGHT } from "./form-fields"

/** Export / Import / New buttons above the contacts list, shown per role. */
export function ContactsHeaderActions() {
  const { can } = useWorkspace()
  const searchParams = useSearchParams()

  // The export covers what the list is showing: same search and filters.
  const exportParams = new URLSearchParams()
  for (const key of ["q", "owner", "company", "tag"]) {
    const value = searchParams.get(key)
    if (value) exportParams.set(key, value)
  }
  const query = exportParams.toString()

  return (
    <>
      {can("records.export") && (
        <Button
          variant="outline"
          className={CONTROL_HEIGHT}
          nativeButton={false}
          render={<a href={`/api/contacts/export${query ? `?${query}` : ""}`} download />}
        >
          <Download /> Export
        </Button>
      )}
      {can("records.import") && <ImportContactsButton />}
      <NewContactButton />
    </>
  )
}
