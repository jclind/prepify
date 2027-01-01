// Turns the photo the author chose into the file that's uploaded: framed the way
// they adjusted it, and small enough for Storage.

// How a photo sits in its 4:3 frame. `x` and `y` are percentages, like CSS
// object-position, and `zoom` is 1 when it just fills the frame.
export type PhotoCrop = { x: number; y: number; zoom: number }

// storage.rules refuses a recipe photo of 5 MB or more.
const UPLOAD_LIMIT = 5 * 1000 * 1000
// The largest copy the site serves is well under this.
const LONGEST_SIDE = 2400
const FRAME = 4 / 3

export const ACCEPTED_PHOTOS = ['image/jpeg', 'image/png', 'image/webp']
// Past this, a phone can run out of memory opening it.
export const MAX_PHOTO_BYTES = 50 * 1000 * 1000

// The part of a `width` by `height` photo that shows in the frame.
export const cropArea = (width: number, height: number, { x, y, zoom }: PhotoCrop) => {
  const isWide = width / height > FRAME
  const w = (isWide ? height * FRAME : width) / zoom
  const h = (isWide ? height : width / FRAME) / zoom
  return { left: ((width - w) * x) / 100, top: ((height - h) * y) / 100, width: w, height: h }
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Could not encode the photo'))),
      'image/jpeg',
      quality
    )
  )

// An unadjusted photo under the limit goes up as it is. Throws when the photo
// can't be opened.
export const preparePhoto = async (file: File, crop: PhotoCrop | null): Promise<File> => {
  if (!crop && file.size < UPLOAD_LIMIT) return file
  const photo = await createImageBitmap(file)
  const from = crop
    ? cropArea(photo.width, photo.height, crop)
    : { left: 0, top: 0, width: photo.width, height: photo.height }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(from.width, from.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(from.width * scale))
  canvas.height = Math.max(1, Math.round(from.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  // JPEG has no transparency, and clear areas would turn black.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(
    photo,
    from.left, from.top, from.width, from.height,
    0, 0, canvas.width, canvas.height
  )
  photo.close()
  let blob = await toJpeg(canvas, 0.9)
  for (const quality of [0.8, 0.65, 0.5]) {
    if (blob.size < UPLOAD_LIMIT) break
    blob = await toJpeg(canvas, quality)
  }
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
}
