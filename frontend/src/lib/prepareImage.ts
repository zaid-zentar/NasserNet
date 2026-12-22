/** Largest photo an admin can pick; it is made smaller before it is sent. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024
/** Longest side kept: enough for zoom on a high-density screen. */
const MAX_SIDE = 2000
const QUALITY = 0.88

/**
 * Redraws a photo in the browser before upload. It turns a 10 MB phone photo into a few
 * hundred kB, and leaves out hidden data such as the place where it was taken (Cloudinary
 * keeps the original file reachable). Falls back to the file itself where the browser
 * cannot decode it: Cloudinary then checks it.
 */
export async function prepareImage(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return file
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  context?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  if (!context) return file

  // WebP keeps transparency. A browser that cannot write it answers with PNG, also accepted.
  const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp'
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, QUALITY))
  if (!blob) return file
  const extension = blob.type.replace('image/', '').replace('jpeg', 'jpg')
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${extension}`, { type: blob.type })
}
