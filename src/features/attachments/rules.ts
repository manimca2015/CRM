// Upload rules shared by the browser (instant feedback) and the Server
// Actions (the check that counts). Pure: no storage or database access.

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/heic",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/rtf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed",
]

export const ACCEPT_ATTRIBUTE = ALLOWED_MIME_TYPES.join(",")

export const MAX_FILE_NAME_LENGTH = 255

/** `text/plain; charset=utf-8` → `text/plain` */
export function baseMimeType(mimeType: string | null | undefined) {
  return (mimeType ?? "").split(";")[0].trim().toLowerCase()
}

export function isAllowedMimeType(mimeType: string | null | undefined) {
  return ALLOWED_MIME_TYPES.includes(baseMimeType(mimeType))
}

/** Why a file cannot be attached, or null when it can. */
export function uploadProblem(
  file: { fileName: string; mimeType: string; sizeBytes: number },
  maxBytes: number
): string | null {
  const name = file.fileName.trim()
  if (!name) return "The file needs a name."
  if (name.length > MAX_FILE_NAME_LENGTH) return "That file name is too long."
  if (/[\\/\u0000-\u001f]/.test(name)) return "That file name contains characters that aren't allowed."
  if (!isAllowedMimeType(file.mimeType)) {
    return "That file type isn't supported. Attach a PDF, image, Office document, text, CSV or ZIP file."
  }
  if (!Number.isInteger(file.sizeBytes) || file.sizeBytes <= 0) return "That file is empty."
  if (file.sizeBytes > maxBytes) {
    return `That file is too large. The limit is ${Math.floor(maxBytes / (1024 * 1024))} MB.`
  }
  return null
}

/**
 * Whether `key` is an object directly inside `folder` (which ends in "/"),
 * with a name made only of the characters our own key builder produces.
 */
export function keyIsInFolder(key: string, folder: string) {
  if (!folder.endsWith("/") || !key.startsWith(folder)) return false
  return /^[\w.\-]+$/.test(key.slice(folder.length)) && !key.includes("..")
}

export function bytesToMb(bytes: number) {
  return bytes / (1024 * 1024)
}
