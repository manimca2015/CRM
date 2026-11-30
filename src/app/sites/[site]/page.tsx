import { redirect } from "next/navigation"
import { requireTenantContext } from "@/lib/context"

export default async function TenantIndex() {
  await requireTenantContext()
  redirect("/dashboard")
}
