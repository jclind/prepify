import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  recipeImageVariantUrl,
  recipeImageSrcSet,
} from 'src/util/recipeImageVariants'

// A real-shape Firebase Storage download URL (legacy prod bucket, with token).
const ORIGINAL =
  'https://firebasestorage.googleapis.com/v0/b/prepify-9b974.appspot.com/o/recipeImages%2FCinnamon-Raisin-Granola-4.jpg?alt=media&token=9fa71bb6-04ef-4923-9015-73d90abce7e9'

describe('recipeImageVariantUrl', () => {
  it('swaps in the _WxW.webp variant beside the original and drops the token', () => {
    expect(recipeImageVariantUrl(ORIGINAL, 400)).toBe(
      'https://firebasestorage.googleapis.com/v0/b/prepify-9b974.appspot.com/o/recipeImages%2FCinnamon-Raisin-Granola-4_400x400.webp?alt=media'
    )
  })

  it('matches the resizer for an I2 upload at recipeImages/{uid}/{uuid}', () => {
    const url =
      'https://firebasestorage.googleapis.com/v0/b/b1/o/recipeImages%2Fuid1%2F9f3c1d2e-aaaa-4bbb-8ccc-0123456789ab?alt=media&token=t'
    const variant = recipeImageVariantUrl(url, 800)!
    expect(decodeURIComponent(variant.match(/\/o\/([^?]+)/)![1])).toBe(
      'recipeImages/uid1/9f3c1d2e-aaaa-4bbb-8ccc-0123456789ab_800x800'
    )
  })

  it('keeps an unknown extension and swaps a known one case-insensitively', () => {
    const base = 'https://firebasestorage.googleapis.com/v0/b/b1/o/recipeImages%2F'
    expect(recipeImageVariantUrl(`${base}a.heic?alt=media`, 400)).toBe(
      `${base}a.heic_400x400?alt=media`
    )
    expect(recipeImageVariantUrl(`${base}a.JPG?alt=media`, 400)).toBe(
      `${base}a_400x400.webp?alt=media`
    )
  })

  it('returns null for empty / non-Firebase / dotfile URLs', () => {
    expect(recipeImageVariantUrl('', 400)).toBeNull()
    expect(recipeImageVariantUrl(null, 400)).toBeNull()
    expect(recipeImageVariantUrl(undefined, 400)).toBeNull()
    // Cypress E2E bridge returns this fake URL — must not be transformed.
    expect(
      recipeImageVariantUrl('https://cypress.test/fake-recipe-image.jpg', 400)
    ).toBeNull()
    expect(recipeImageVariantUrl('https://example.com/img.jpg', 400)).toBeNull()
    // Dotfile with no stem (e.g. an object literally named ".jpg").
    expect(
      recipeImageVariantUrl(
        'https://firebasestorage.googleapis.com/v0/b/b1/o/recipeImages%2F.jpg?alt=media',
        400
      )
    ).toBeNull()
  })
})

describe('recipeImageSrcSet (feature-flag gating)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('returns undefined when the flag is off (the default)', () => {
    // Imported at top of file with VITE_IMAGE_VARIANTS_ENABLED unset ⇒ disabled.
    expect(recipeImageSrcSet(ORIGINAL)).toBeUndefined()
  })

  it('composes a full srcset over every width when the flag is on', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_IMAGE_VARIANTS_ENABLED', 'true')
    const mod = await import('src/util/recipeImageVariants')

    const srcset = mod.recipeImageSrcSet(ORIGINAL)
    expect(srcset).toBeDefined()
    for (const w of mod.RECIPE_IMAGE_VARIANT_WIDTHS) {
      expect(srcset).toContain(`_${w}x${w}.webp?alt=media ${w}w`)
    }
    expect(srcset!.split(',').length).toBe(
      mod.RECIPE_IMAGE_VARIANT_WIDTHS.length
    )
  })

  it('leaves out the copies above maxWidth', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_IMAGE_VARIANTS_ENABLED', 'true')
    const mod = await import('src/util/recipeImageVariants')

    const widths = mod
      .recipeImageSrcSet(ORIGINAL, mod.CARD_IMAGE_MAX_WIDTH)!
      .split(', ')
      .map(c => c.split(' ')[1])
    expect(widths).toEqual(['400w', '800w'])
  })
})
