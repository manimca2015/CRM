import type { Metadata } from "next"
import { Suspense } from "react"
import { ContactDetail } from "@/features/contacts/contact-detail"
import { DetailSkeleton } from "@/features/contacts/list-skeleton"

export const metadata: Metadata = { title: "Contact" }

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
