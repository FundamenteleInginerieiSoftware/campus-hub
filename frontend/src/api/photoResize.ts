// Phone photos are often 4-12 MB and 4000+ px wide, more than the 5 MB the backend accepts (#396).
// 1600 px on the long side is still sharp enough for an admin to see a cracked screen or a bent pin,
// and as a JPEG at 0.85 it is usually 200-600 KB, so the upload is also quick on mobile data.
const MAX_SIDE = 1600
const JPEG_QUALITY = 0.85
// Below this size and already small enough in pixels, a photo is sent as it is.
const SMALL_ENOUGH_BYTES = 1.5 * 1024 * 1024

/**
 * Returns a smaller JPEG copy of a large photo, or the same file when it is already small or when the
 * browser cannot read it. In that case the backend still checks type and size, so nothing unsafe gets through.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  let bitmap: ImageBitmap
  try {
    // 'from-image' applies the EXIF orientation, so a photo taken with the phone upright stays upright
    // (the canvas below draws raw pixels and would otherwise lose the rotation).
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return file
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size <= SMALL_ENOUGH_BYTES) {
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    if (!context) {
      return file
    }
    // JPEG has no transparency: without a white background, transparent parts of a PNG turn black.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    if (!blob || blob.size >= file.size) {
      return file
    }
    const name = file.name.replace(/\.[^.]*$/, '') + '.jpg'
    return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified })
  } finally {
    bitmap.close()
  }
}
