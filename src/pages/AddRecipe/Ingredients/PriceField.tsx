import React, { FC, useEffect, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import { IngredientsType, ParsedIngredient } from 'types'
import { estimateOf, parseAuthorPrice } from 'src/util/authorPrice'
import { ingredientPriceCents } from 'src/util/ingredientPrice'
import { dollars, priceFieldAmount } from 'src/pages/AddRecipe/Ingredients/rowPrice'

const PRICE_HELP = 'Enter a price from $0 to $500, like 1.25.'

type PriceFieldProps = {
  ingredient: Extract<IngredientsType, { parsedIngredient: ParsedIngredient }>
  // Null clears the author's price, which brings back the estimate.
  onSave: (cents: number | null) => void
  // `byKey` says Enter or Escape closed it, so the row takes focus back.
  onClose: (byKey: boolean) => void
}

// The open price box on a row. Enter or leaving it saves, Escape cancels.
const PriceField: FC<PriceFieldProps> = ({ ingredient, onSave, onClose }) => {
  const cents = ingredientPriceCents(ingredient)
  // Leaving this text alone keeps the row as it is, so looking at an estimate
  // doesn't turn it into the author's price.
  const [openedWith] = useState(cents === null ? '' : dollars(cents))
  const [text, setText] = useState(openedWith)
  const inputRef = useRef<HTMLInputElement>(null)
  // Closing with a key removes the box, and some browsers still send its blur.
  const closedRef = useRef(false)

  useEffect(() => {
    inputRef.current?.focus()
    // Typing replaces the old price.
    inputRef.current?.select()
  }, [])

  const close = (byKey: boolean) => {
    closedRef.current = true
    onClose(byKey)
  }

  const save = (byKey: boolean) => {
    if (closedRef.current) return
    const typed = text.trim()
    const price = typed === '' ? null : parseAuthorPrice(typed)
    if (typed === openedWith || (price !== null && price === parseAuthorPrice(openedWith))) {
      close(byKey)
      return
    }
    if (typed !== '' && price === null) {
      toast.error(byKey ? PRICE_HELP : `That price wasn't saved. ${PRICE_HELP}`, {
        id: 'row-price',
      })
      // Enter keeps the box open to fix. Leaving closes it: pulling focus back
      // would trap a keyboard user in it.
      if (!byKey) close(false)
      return
    }
    onSave(price)
    close(byKey)
  }

  const estimate = estimateOf(ingredient.ingredientData)
  const amount = priceFieldAmount(ingredient.parsedIngredient)
  return (
    <span className='cr-price-edit'>
      {amount && <span className='amount'>{amount}</span>}
      <span aria-hidden='true'>$</span>
      <input
        ref={inputRef}
        type='text'
        inputMode='decimal'
        autoComplete='off'
        aria-label={`Price in dollars for ${ingredient.parsedIngredient.originalIngredientString}`}
        placeholder={estimate ? dollars(estimate.totalPriceUSACents) : '0.00'}
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault()
            save(true)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            close(true)
          }
        }}
        onBlur={() => save(false)}
      />
    </span>
  )
}

export default PriceField
