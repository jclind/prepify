import React, { ComponentPropsWithoutRef, FC } from 'react'
import { useRecipeImageSrcSet } from 'src/hooks/useRecipeImageSrcSet'
import { CARD_IMAGE_MAX_WIDTH } from 'src/util/recipeImageVariants'

type RecipeImageProps = Omit<
  ComponentPropsWithoutRef<'img'>,
  'srcSet' | 'onError'
> & {
  // How wide the photo is drawn, so the browser can pick the smallest copy.
  sizes: string
  alt: string
}

/**
 * A plain `<img>` for a small recipe photo. It loads a resized copy and goes
 * back to the original `src` if that copy fails. The caller's CSS sizes it.
 */
const RecipeImage: FC<RecipeImageProps> = ({ src, sizes, alt, ...rest }) => {
  const { srcSet, onVariantError } = useRecipeImageSrcSet(
    src,
    CARD_IMAGE_MAX_WIDTH
  )
  return (
    <img
      {...rest}
      src={src}
      srcSet={srcSet}
      sizes={srcSet && sizes}
      alt={alt}
      onError={onVariantError}
    />
  )
}

export default RecipeImage
