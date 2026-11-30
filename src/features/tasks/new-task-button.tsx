"use client"

import { Plus } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { TaskFormDialog } from "./task-form-dialog"
import type { TaskFormOptions } from "./types"

export function NewTaskButton({
  options,
  variant = "default",
}: {
  options: TaskFormOptions
  variant?: "default" | "outline"
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant={variant} className="h-11 md:h-9" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        New task
      </Button>
      <TaskFormDialog open={open} onOpenChange={setOpen} options={options} />
    </>
  )
}
