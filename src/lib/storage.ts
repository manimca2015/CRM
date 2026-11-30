import "server-only"

import { randomUUID } from "node:crypto"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

function requiredEnv(name: string) {
  const value = process.env[name]

  if (!value) {
    throw new Error(`${name} is not set. Add it to .env before using object storage.`)
  }

  return value
}

/** Private bucket: deal/contact documents. Only reachable via presigned URLs. */
export const bucketName = requiredEnv("AWS_S3_BUCKET_NAME")

/**
 * Optional `public_read` bucket for tenant logos/favicons. When it (and
 * NEXT_PUBLIC_ASSET_BASE_URL, its public/CDN origin) is not configured,
 * branding assets live in the private bucket under `tenants/{id}/branding/`
 * and are served by /api/branding, which exposes only that prefix.
 */
export const publicBucketName = process.env.AWS_S3_PUBLIC_BUCKET_NAME || null
const publicAssetBaseUrl = process.env.NEXT_PUBLIC_ASSET_BASE_URL?.replace(/\/$/, "") || null
const hasPublicBucket = Boolean(publicBucketName && publicAssetBaseUrl)

export const s3 = new S3Client({
  endpoint: requiredEnv("AWS_ENDPOINT_URL_S3"),
  region: requiredEnv("AWS_REGION"),
  credentials: {
    accessKeyId: requiredEnv("AWS_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnv("AWS_SECRET_ACCESS_KEY"),
  },
  forcePathStyle: true,
})

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024
export const MAX_BRANDING_BYTES = 2 * 1024 * 1024
export const BRANDING_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]

/** Keeps a readable file name while removing anything unsafe in an object key. */
export function safeFileName(name: string) {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(-120)
  return cleaned || "file"
}

export function tenantPrefix(tenantId: string) {
  return `tenants/${tenantId}/`
}

/** `tenants/{tenant_id}/deals/{deal_id}/{uuid}-{file}` (or `contacts/...`). */
export function attachmentKey(
  tenantId: string,
  parent: { dealId: string } | { contactId: string },
  fileName: string
) {
  const folder =
    "dealId" in parent ? `deals/${parent.dealId}` : `contacts/${parent.contactId}`
  return `${tenantPrefix(tenantId)}${folder}/${randomUUID()}-${safeFileName(fileName)}`
}

export function brandingKey(tenantId: string, kind: "logo" | "favicon", fileName: string) {
  return `${tenantPrefix(tenantId)}branding/${kind}-${randomUUID()}-${safeFileName(fileName)}`
}

const BRANDING_KEY_RE = /^tenants\/[0-9a-f-]{36}\/branding\/[\w.\-]+$/i

export function isBrandingKey(key: string) {
  return BRANDING_KEY_RE.test(key)
}

/** A key may only be used by the tenant whose prefix it carries. */
export function keyBelongsToTenant(key: string, tenantId: string) {
  return key.startsWith(tenantPrefix(tenantId)) && !key.includes("..")
}

/** Short-lived URL the browser PUTs the file to directly. */
export function presignUpload(
  key: string,
  contentType: string,
  expiresInSeconds = 300
) {
  return getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: bucketName, Key: key, ContentType: contentType }),
    { expiresIn: expiresInSeconds }
  )
}

/** Short-lived download URL for a private object. */
export function presignDownload(
  key: string,
  fileName: string,
  expiresInSeconds = 60
) {
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${safeFileName(fileName)}"`,
    }),
    { expiresIn: expiresInSeconds }
  )
}

/** Size/type of an uploaded object, or null if it does not exist. */
export async function headObject(key: string) {
  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }))
    return { sizeBytes: head.ContentLength ?? 0, mimeType: head.ContentType ?? null }
  } catch {
    return null
  }
}

export function uploadObject(key: string, body: Uint8Array, contentType?: string) {
  return s3.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  )
}

export function getObject(key: string) {
  return s3.send(new GetObjectCommand({ Bucket: bucketName, Key: key }))
}

export function deleteObject(key: string) {
  return s3.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }))
}

/** Stores a logo/favicon and returns its key plus the URL browsers load it from. */
export async function uploadBrandingAsset(
  tenantId: string,
  kind: "logo" | "favicon",
  file: { name: string; type: string; bytes: Uint8Array }
) {
  const key = brandingKey(tenantId, kind, file.name)
  if (hasPublicBucket) {
    await s3.send(
      new PutObjectCommand({
        Bucket: publicBucketName!,
        Key: key,
        Body: file.bytes,
        ContentType: file.type,
        CacheControl: "public, max-age=31536000, immutable",
      })
    )
    return { key, url: `${publicAssetBaseUrl}/${key}` }
  }
  await uploadObject(key, file.bytes, file.type)
  return { key, url: `/api/branding/${key}` }
}

export async function deleteBrandingAsset(key: string) {
  if (!isBrandingKey(key)) return
  await s3
    .send(new DeleteObjectCommand({ Bucket: hasPublicBucket ? publicBucketName! : bucketName, Key: key }))
    .catch(() => undefined)
}
