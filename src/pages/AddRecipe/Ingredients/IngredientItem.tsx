import React, { FC, useEffect, useRef, useState } from 'react'
import Skeleton from 'react-loading-skeleton'
import { IngredientsType } from 'types'
import { RotateCwIcon, ShoppingBasketIcon } from 'src/Components/icons'
import { skeletonBase } from 'src/util/loadingStyles'
import IngredientItemText from 'src/Components/IngredientItemText/IngredientItemText'
import { INGREDIENT_DAILY_LIMIT_CODE, INGREDIENT_RATE_LIMIT_CODE } from 'src/api/recipes'
import { INGREDIENT_MAX_LENGTH, LABEL_MAX_LENGTH } from 'src/util/recipeLimits'
import { IngredientStatus } from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'
import PriceField from 'src/pages/AddRecipe/Ingredients/PriceField'
import { priceLabel, rowPrice } from 'src/pages/AddRecipe/Ingredients/rowPrice'
import RowText from 'src/pages/AddRecipe/lists/RowText'

// What a row is called in button names and announcements.
export const ingredientName = (row: IngredientsType) =>
  'label' in row ? row.label : row.parsedIngredient.originalIngredientString

type IngredientItemProps = {
  ingredient: IngredientsType
  status?: IngredientStatus
  isPricing: boolean
  // Null closes the price box.
  setPricing: (id: string | null) => void
  onEdit: (id: string, text: string) => void
  onPrice: (id: string, cents: number | null) => void
  onRetry: (id: string) => void
}

// True until a rate-limited lookup may be tried again.
const useCoolingDown = (retryAt: number | undefined) => {
  const [cooling, setCooling] = useState(() => !!retryAt && retryAt > Date.now())
  useEffect(() => {
    const wait = (retryAt ?? 0) - Date.now()
    setCooling(wait > 0)
    if (wait <= 0) return
    const timer = setTimeout(() => setCooling(false), wait)
    return () => clearTimeout(timer)
  }, [retryAt])
  return cooling
}

// The middle of an ingredient row: picture, text and price. The list around it
// draws the handle and the remove button.
const IngredientItem: FC<IngredientItemProps> = ({
  ingredient,
  status,
  isPricing,
  setPricing,
  onEdit,
  onPrice,
  onRetry,
}) => {
  const priceRef = useRef<HTMLButtonElement>(null)
  const refocusRef = useRef(false)
  useEffect(() => {
    if (!isPricing && refocusRef.current) priceRef.current?.focus({ preventScroll: true })
    refocusRef.current = false
  }, [isPricing])

  const error = 'error' in ingredient ? ingredient.error : undefined
  const isCoolingDown = useCoolingDown(
    error?.code === INGREDIENT_RATE_LIMIT_CODE ? error.retryAt : undefined
  )

  if ('label' in ingredient) {
    return (
      <RowText
        className='section'
        text={ingredient.label}
        label='Edit section name'
        maxLength={LABEL_MAX_LENGTH}
        onSave={text => onEdit(ingredient.id, text)}
      >
        {ingredient.label}
      </RowText>
    )
  }

  const line = ingredientName(ingredient)
  const isLoading = status === 'loading'
  const image = ingredient.ingredientData?.imagePath
  const price = rowPrice(ingredient)
  return (
    <>
      <span className='cr-pic' aria-hidden='true'>
        {isLoading ? (
          <Skeleton className='img' baseColor={skeletonBase} />
        ) : image ? (
          <img src={image} alt='' loading='lazy' />
        ) : (
          <ShoppingBasketIcon />
        )}
      </span>
      <RowText
        text={line}
        label='Edit ingredient'
        maxLength={INGREDIENT_MAX_LENGTH}
        onSave={text => onEdit(ingredient.id, text)}
      >
        <IngredientItemText parsed={ingredient.parsedIngredient} />
      </RowText>
      {isPricing ? (
        <PriceField
          ingredient={ingredient}
          onSave={cents => onPrice(ingredient.id, cents)}
          onClose={byKey => {
            refocusRef.current = byKey
            setPricing(null)
          }}
        />
      ) : isLoading ? (
        <span className='cr-price loading'>
          <span className='sr-only'>Looking up the price</span>
          <Skeleton baseColor={skeletonBase} />
        </span>
      ) : (
        <span className='cr-price-cell'>
          {status === 'error' && (
            <button
              type='button'
              className='cr-retry'
              aria-label={`Look up the price of ${line} again`}
              title={
                isCoolingDown
                  ? 'Too many lookups. Wait a moment before trying again'
                  : error?.code === INGREDIENT_DAILY_LIMIT_CODE
                    ? "Today's lookup limit is reached. Try again tomorrow"
                    : 'Look up the price again'
              }
              disabled={isCoolingDown}
              onClick={() => onRetry(ingredient.id)}
            >
              <RotateCwIcon />
            </button>
          )}
          <button
            type='button'
            ref={priceRef}
            className={`cr-price ${price.kind}`}
            title={price.title || undefined}
            aria-label={priceLabel(price, line)}
            onClick={() => setPricing(ingredient.id)}
          >
            <span>{price.text}</span>
          </button>
        </span>
      )}
    </>
  )
}

export default React.memo(IngredientItem)
