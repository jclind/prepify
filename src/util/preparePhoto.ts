// Turns a photo someone chose into the file that's uploaded: framed the way they
// adjusted it, small enough for Storage, and without the hidden data a phone adds.

// How a photo sits in its 4:3 frame. `x` and `y` are percentages, like CSS
// object-position, and `zoom` is 1 when it just fills the frame.
export type PhotoCrop = { x: number; y: number; zoom: number }

// storage.rules refuses a photo of 5 MB or more.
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

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Could not encode the photo'))),
      type,
      quality
    )
  )

// An <img> turns a sideways phone photo upright in every browser. Not decode():
// Chrome refuses a 48-megapixel photo there, but draws it fine.
const openPhoto = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const photo = new Image()
    photo.onload = () => {
      URL.revokeObjectURL(url)
      resolve(photo)
    }
    photo.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("That photo couldn't be opened. Please try another one."))
    }
    photo.src = url
  })

// Always makes a new file, even when nothing was adjusted. Uploads are public,
// and the original can hold the GPS position where the photo was taken.
export const preparePhoto = async (file: File, crop: PhotoCrop | null): Promise<File> => {
  const photo = await openPhoto(file)
  const { naturalWidth, naturalHeight } = photo
  const from = crop
    ? cropArea(naturalWidth, naturalHeight, crop)
    : { left: 0, top: 0, width: naturalWidth, height: naturalHeight }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(from.width, from.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(from.width * scale))
  canvas.height = Math.max(1, Math.round(from.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  ctx.drawImage(
    photo,
    from.left, from.top, from.width, from.height,
    0, 0, canvas.width, canvas.height
  )
  const named = (blob: Blob, ending: string) =>
    new File([blob], file.name.replace(/\.\w+$/, '') + ending, { type: blob.type })

  if (file.type === 'image/png') {
    const png = await encode(canvas, 'image/png')
    if (png.size < UPLOAD_LIMIT) return named(png, '.png')
  }
  // JPEG has no transparency, and clear areas would turn black.
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  let blob = await encode(canvas, 'image/jpeg', 0.9)
  for (const quality of [0.8, 0.65, 0.5]) {
    if (blob.size < UPLOAD_LIMIT) break
    blob = await encode(canvas, 'image/jpeg', quality)
  }
  return named(blob, '.jpg')
}
