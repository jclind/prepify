/**
 * Responsive-image helpers for recipe photos (BACKLOG I1).
 *
 * Recipe images are uploaded full-resolution to Firebase Storage. The
 * `generateRecipeImageVariants` Cloud Function (functions/, ported from the
 * Firebase "Resize Images" extension it replaces) generates fixed-width WebP
 * variants next to each original. See `docs/IMAGE_PIPELINE.md` for the deploy +
 * backfill runbook. This module turns a stored original-image URL into a
 * `srcset` over those variants so cards and the hero download an appropriately
 * sized image instead of the full original (the main mobile-LCP lever).
 *
 * Two independent safety nets keep this from ever showing a broken image:
 *   1. `VITE_IMAGE_VARIANTS_ENABLED` gates srcset emission entirely. Until the
 *      function is deployed AND existing images are backfilled, it stays off
 *      and every consumer renders only the original `src` — zero 404s, zero
 *      behaviour change from before I1. (This is why the frontend can ship and
 *      merge ahead of the owner-gated function deploy.)
 *   2. Even with the flag on, consumers keep the original as the `<img src>` and
 *      fall back to it on a variant load error — covering legacy/un-backfilled
 *      images (the catalog spans more than one Storage bucket) and the brief
 *      window after an upload before the function finishes generating variants.
 */

// Variant bounding-box widths, ascending. Each value is BOTH the resizer's
// box width (`imageSizes` in functions/src/resize.ts) and the
// srcset `w` descriptor. This array is the single source of truth for the
// variant naming built below. Keep it in lockstep with functions/src/resize.ts.
export const RECIPE_IMAGE_VARIANT_WIDTHS = [400, 800, 1600] as const

// The largest copy a recipe card offers. A 3x phone shows a card about 350 px
// wide, so without a limit it picks the 1600 copy, at two to three times the
// bytes of the 800 one for a difference that's hard to see at that size.
export const CARD_IMAGE_MAX_WIDTH = 800

// `sizes` for each place a recipe photo shows. src/early.ts preloads with the same
// ones, so the file it fetches is the file the <img> picks.
export const CARD_IMAGE_SIZES = '(max-width: 700px) 90vw, 300px'
// The grid in Home.scss: one column, then two, then four.
export const HOME_CARD_IMAGE_SIZES =
  '(max-width: 520px) 90vw, (max-width: 1100px) 45vw, 300px'
// The photo is 400 px wide beside the title. A copy's width is that of the square it
// fits in, so a portrait photo's 400 copy is only 267 px across, and looked soft.
// Asking for 600 gets the 800 copy. A 2x screen gets that one from 400 already.
export const HERO_IMAGE_SIZES =
  '(max-width: 820px) 100vw, (min-resolution: 1.5dppx) 400px, 600px'

// Output format the resizer emits (`IMAGE_TYPE=webp`).
const VARIANT_EXTENSION = 'webp'

// File extensions the resizer recognizes as images. Only these get swapped for
// .webp in the variant name. Same list as functions/src/resize.ts.
const SOURCE_IMAGE_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'tif',
  'tiff',
  'webp',
  'gif',
  'avif',
  'jfif',
]

/**
 * Feature flag. The function must be deployed AND existing images backfilled
 * before variants exist, so this defaults off (unset ⇒ disabled). The owner
 * flips it on after running the deploy/backfill in `docs/IMAGE_PIPELINE.md`.
 */
export const IMAGE_VARIANTS_ENABLED =
  import.meta.env.VITE_IMAGE_VARIANTS_ENABLED === 'true'

// A Firebase Storage download URL looks like:
//   https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<enc-path>?alt=media&token=…
// where <enc-path> is the object path with every "/" encoded as "%2F". Capture
// the "…/o/" prefix (group 1) and the encoded path up to the query (group 2).
const FIREBASE_STORAGE_URL =
  /^(https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/)([^?]+)/

/**
 * Build the resized-variant URL for `width` from a stored original URL, or
 * `null` if `url` isn't a recognizable Firebase Storage object URL (empty, a
 * legacy/other host, the Cypress fake URL, …).
 *
 * The variant URL is **token-less**: it relies on the bucket's public-read
 * Storage rule (`allow read: if true`), so it needs no per-object download token
 * — which matters because each resized object has its own token we can't derive
 * from the original's. (Verified: token-less reads return 200 under the current
 * rules.) Deriving from the stored URL string keeps this bucket-agnostic, so it
 * works across the mixed-bucket catalog.
 */
export function recipeImageVariantUrl(
  url: string | undefined | null,
  width: number
): string | null {
  if (!url) return null
  const match = url.match(FIREBASE_STORAGE_URL)
  if (!match) return null
  const [, base, encodedPath] = match

  let objectPath: string
  try {
    objectPath = decodeURIComponent(encodedPath)
  } catch {
    return null // malformed percent-encoding
  }

  // Split dir / filename / extension so the variant sits beside the original,
  // using the resizer's naming rule (functions/src/resize.ts, ported from the
  // Resize Images extension). Only a known image extension is swapped for
  // .webp. Any other name, including the extensionless uuids that uploads have
  // used since I2, keeps its full name and gets only the size suffix:
  //   recipeImages/{uid}/{uuid}  ->  recipeImages/{uid}/{uuid}_400x400
  //   recipeImages/photo.jpg     ->  recipeImages/photo_400x400.webp
  // The extensionless variant still has content type image/webp.
  const slash = objectPath.lastIndexOf('/')
  const dir = slash === -1 ? '' : objectPath.slice(0, slash + 1)
  const file = slash === -1 ? objectPath : objectPath.slice(slash + 1)
  const dot = file.lastIndexOf('.')
  if (dot === 0) return null // dotfile with no stem, e.g. ".jpg"
  const ext = dot === -1 ? '' : file.slice(dot + 1).toLowerCase()

  const variantPath = SOURCE_IMAGE_EXTENSIONS.includes(ext)
    ? `${dir}${file.slice(0, dot)}_${width}x${width}.${VARIANT_EXTENSION}`
    : `${dir}${file}_${width}x${width}`
  return `${base}${encodeURIComponent(variantPath)}?alt=media`
}

/**
 * A `srcset` string over the width variants for a stored original URL, up to
 * `maxWidth`, or
 * `undefined` when variants are disabled or the URL yields none — so it drops
 * straight onto `<img srcSet={...}>` (undefined omits the attribute).
 */
export function recipeImageSrcSet(
  url: string | undefined | null,
  maxWidth: number = Infinity
): string | undefined {
  if (!IMAGE_VARIANTS_ENABLED) return undefined
  const set = RECIPE_IMAGE_VARIANT_WIDTHS.filter(w => w <= maxWidth).map(w => {
    const variant = recipeImageVariantUrl(url, w)
    return variant ? `${variant} ${w}w` : null
  }).filter((v): v is string => v !== null)
  return set.length ? set.join(', ') : undefined
}
