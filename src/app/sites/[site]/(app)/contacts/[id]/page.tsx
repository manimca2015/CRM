import type { Metadata } from "next"
import { Suspense } from "react"
import { ContactDetail } from "@/features/contacts/contact-detail"
import { DetailSkeleton } from "@/features/contacts/list-skeleton"

export const metadata: Metadata = { title: "Contact" }
// Applies to the Server Actions used on this page (AI tag suggestions).
export const maxDuration = 60

export default function ContactPage({
  params,
}: {
  params: Promise<{ site: string; id: string }>
}) {
  return (
    <Suspense fallback={<DetailSkeleton label="contact" />}>
      <ContactDetail params={params} />
    </Suspense>
  )
}
