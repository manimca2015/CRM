import { getObject, isBrandingKey } from "@/lib/storage"

// Public read path for tenant logos/favicons when no public_read bucket is
// configured. Only `tenants/{id}/branding/*` keys are ever served from here;
// everything else in the bucket stays private behind presigned URLs.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> }
) {
  const key = (await params).key.map(decodeURIComponent).join("/")
  if (!isBrandingKey(key)) return new Response("Not found", { status: 404 })

  try {
    const object = await getObject(key)
    if (!object.Body) return new Response("Not found", { status: 404 })
    return new Response(object.Body.transformToWebStream(), {
      headers: {
        "Content-Type": object.ContentType ?? "application/octet-stream",
        // Keys contain a random id and are never overwritten.
        "Cache-Control": "public, max-age=31536000, immutable",
        // SVG logos are user-uploaded: never let one run script if opened directly.
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch {
    return new Response("Not found", { status: 404 })
  }
}
