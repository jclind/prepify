import { useState } from 'react'
import { recipeImageSrcSet } from 'src/util/recipeImageVariants'

/**
 * The `srcset` for a recipe photo, dropped for good once one of its resized
 * copies fails to load (a photo with no copies yet), so the `<img>` retries with
 * the original `src`. Call `onVariantError` from the image's `onError`. Another
 * photo's URL starts fresh.
 */
export function useRecipeImageSrcSet(
  url: string | undefined | null,
  maxWidth?: number
) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  return {
    srcSet: url === failedUrl ? undefined : recipeImageSrcSet(url, maxWidth),
    onVariantError: () => setFailedUrl(url ?? null),
  }
}
