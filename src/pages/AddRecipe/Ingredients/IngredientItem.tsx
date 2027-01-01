import { AlertCircleIcon, CloseIcon, DragIcon, RotateCwIcon, ShoppingBasketIcon } from 'src/Components/icons'
import React, { FC, useState, useRef, useEffect } from 'react'
import { DraggableProvided, DraggableStateSnapshot } from '@hello-pangea/dnd'
import Skeleton from 'react-loading-skeleton'
import { skeletonBase as skeletonColor, spinnerColor } from 'src/util/loadingStyles'
import { parseIngredientString } from '@jclind/ingredient-parser'
import { toast } from 'react-hot-toast'
import RecipeAPI, {
  INGREDIENT_DAILY_LIMIT_CODE,
  INGREDIENT_RATE_LIMIT_CODE,
} from 'src/api/recipes'
import { IngredientsType, ParsedIngredient } from 'types'
import FormInput from 'src/Components/Form/FormInput'
import {
  IngredientEnrichTimeoutError,
  withTimeout,
} from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'
import { IngredientStatus } from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'
import {
  focusNextRemove,
  ignoreHeldKey,
} from 'src/pages/AddRecipe/ListComponents/focusNextRemove'
import '../ListComponents/Item.scss'
import { TailSpin } from 'src/Components/TailSpin/TailSpin'
import { INGREDIENT_MAX_LENGTH, LABEL_MAX_LENGTH } from 'src/util/recipeLimits'
import { ingredientPriceCents, priceCents } from 'src/util/ingredientPrice'
import {
  carryAuthorPrice,
  estimateOf,
  parseAuthorPrice,
  withAuthorPrice,
  withoutAuthorPrice,
} from 'src/util/authorPrice'
import { formatIngredientQuantity } from 'src/util/formatQuantity'
import IngredientItemText from 'src/Components/IngredientItemText/IngredientItemText'


type IngredientItemProps = {
  ingredients: IngredientsType[]
  ingredient?: IngredientsType
  // Sets this row's enrichment status by id (see IngredientsContainer).
  setItemStatus: (id: string, status: IngredientStatus | null) => void
  loading?: boolean
  errored?: boolean
  provided?: DraggableProvided
  snapshot?: DraggableStateSnapshot
  removeIngredient: (id: string) => void
  retryIngredient: (id: string) => void
  // Marks a lookup for a row as its newest. The returned check says whether it
  // still is, so a late result can't overwrite a newer one.
  startLookup: (id: string) => () => boolean
  setIngredients: React.Dispatch<React.SetStateAction<IngredientsType[]>>
}

// Per-ingredient price for the row, carrying the parser's own provenance so a
// guess doesn't render with the authority of a measured number. Five states:
//
//   'exact'    — a mass measure. unit → grams is exact and density-independent.
//   'estimate' — a volume measure converted through an average density (a cup
//                of flour genuinely varies ±20%), or a per-item price
//                multiplied by a count. Same number, marked as a guess.
//   'free'     — a real price that happens to be 0 (parser 2.2.0): water, or an
//                amount left to the cook like "to taste". Renders identically
//                to 'exact', no badge and no styling of its own. It exists only
//                so the row can say why the number is 0, since $0.00 next to
//                "salt and pepper" otherwise reads as broken.
//   'author'   — a price the recipe author typed. Renders like 'exact'.
//                Clearing it brings back the lookup's price, if there was one.
//   'none'     — no price at all. Since @jclind/ingredient-parser 2.1.0 the
//                parser declines rather than guessing when a measure can't be
//                priced, which is why this is now common enough to deserve real
//                copy. It matters because calculateServingPrice skips these
//                rows silently, so the per-serving total understates until the
//                author supplies a price, which the row's "add price" button
//                lets them do. A row whose lookup failed or found nothing
//                lands here too, and shows the button beside its retry.
//
// Every one of them is a button that opens the price field.
//
// 'free' and 'none' are the pair most easily confused, and the subtotal chip
// depends on keeping them apart: a free row is priced and must not mark the
// total partial.
//
// Rows enriched before priceBasis existed carry a price but no provenance, and
// land in 'exact' on purpose — historical recipes shouldn't all sprout estimate
// markers on the strength of a missing field.
type PriceKind = 'exact' | 'estimate' | 'free' | 'author' | 'none'
type PriceDisplay = { text: string; kind: PriceKind; title: string }

const dollars = (cents: number) => (cents / 100).toFixed(2)

const PRICE_KIND_NAMES: Record<Exclude<PriceKind, 'none'>, string> = {
  exact: '',
  estimate: ', an estimate',
  free: ', a free ingredient',
  author: ', a price you entered',
}

const priceDisplay = (ingredient?: IngredientsType): PriceDisplay => {
  const data =
    ingredient && 'ingredientData' in ingredient ? ingredient.ingredientData : null
  const cents = priceCents(data)

  if (cents === null) {
    return {
      text: 'add price',
      kind: 'none',
      title:
        "We couldn't estimate a price for this ingredient, so it isn't counted in the per-serving cost. Add one yourself.",
    }
  }

  const text = `$${dollars(cents)}`
  const change = 'Select it to enter your own price.'
  // Before the confidence check, though a free price is always 'high': the
  // basis is the more specific fact, and reading it first keeps the branch
  // true if the parser ever downgrades a free row's confidence.
  if (data?.priceBasis === 'free') {
    return {
      text,
      kind: 'free',
      title: `This ingredient is free, so it adds nothing to the cost. ${change}`,
    }
  }
  if (data?.priceBasis === 'author') {
    const estimate = estimateOf(data)
    return {
      text,
      kind: 'author',
      title: estimate
        ? `You entered this price. Select it to change it, or clear it to go back to our $${dollars(estimate.totalPriceUSACents)}.`
        : 'You entered this price. Select it to change it.',
    }
  }
  if (data?.priceConfidence === 'low') {
    return {
      text,
      kind: 'estimate',
      title:
        data.priceBasis === 'unit-estimate'
          ? `Estimated from a per-item price rather than a measured amount. ${change}`
          : `Estimated using an average density for this ingredient, so it can be off by roughly 20%. ${change}`,
    }
  }
  return { text, kind: 'exact', title: change }
}

// What the price field is for, shown beside it: "for 2 cups", "for all 3". It's
// the cost of the row's amount, not of the bag it came from or of one egg. Empty
// when the row has no amount.
const priceFieldAmount = (parsed: ParsedIngredient): string => {
  const { quantity, minQty, maxQty, unit, unitPlural } = parsed
  const amount = formatIngredientQuantity(quantity, minQty, maxQty)
  if (!amount) return ''
  const isMany = Math.max(quantity ?? 0, maxQty ?? 0) > 1
  if (unit) return `for ${amount} ${(isMany && unitPlural) || unit}`
  return isMany ? `for all ${amount}` : `for ${amount}`
}

const IngredientItem: FC<IngredientItemProps> = ({
  ingredients,
  ingredient,
  setItemStatus,
  loading,
  errored,
  provided,
  snapshot,
  removeIngredient,
  retryIngredient,
  startLookup,
  setIngredients,
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const rowText = !ingredient
    ? ''
    : 'label' in ingredient
      ? ingredient.label
      : ingredient.parsedIngredient.originalIngredientString
  const [editedVal, setEditedVal] = useState(rowText)
  const editInputRef = useRef<HTMLInputElement>(null)
  const rowButtonRef = useRef<HTMLButtonElement>(null)
  // Set when the editor closes while it has focus, so the row gets it back.
  const refocusRowRef = useRef(false)
  // The editor is only on the page while it's open, so Tab can't land in a
  // hidden one.
  useEffect(() => {
    if (isEditing) editInputRef.current?.focus()
    else if (refocusRowRef.current) rowButtonRef.current?.focus({ preventScroll: true })
    refocusRowRef.current = false
  }, [isEditing])
  // handleEditSubmit ends by programmatically blur()-ing the input (so a
  // keyboard Enter-submit also exits edit mode visually). That blur()
  // synchronously re-fires the same FormInput's onBlur, which is also wired
  // to submit — without a guard, every Enter-submit double-invokes
  // handleEditSubmit against the same stale closed-over editedVal/ingredient
  // (double network call, double toast). This ref is flipped immediately
  // before the self-triggered blur() and consumed by handleBlur below, so
  // only a genuine user blur (click-away while editing) reaches
  // handleEditSubmit a second time.
  const suppressNextBlurSubmitRef = useRef(false)
  // Guards handleEditSubmit's async path (the getIngredientData enrichment
  // await) against re-entry. Set synchronously at the top of handleEditSubmit
  // — before the first await — and cleared in a finally, so it's already true
  // for the whole pending window. Without it: (a) a genuine blur-away while
  // the row is still awaiting enrichment slips past suppressNextBlurSubmitRef
  // (that flag only guards the submit's own trailing self-blur, not a real
  // user blur) and fires a second, fully duplicate submit against the same
  // stale editedVal; (b) a rapid double-Enter does the same via onEnter. Both
  // mean a duplicate network call, a duplicate 429 toast, and doubled
  // rate-limit consumption. A ref (not state) because it's read/written
  // synchronously inside event handlers and never needs to trigger a render.
  const isSubmittingRef = useRef(false)

  // The author-price editor. Enter or blur saves, Escape cancels. Both Enter
  // and Escape unmount the input, and a browser may still deliver its blur, so
  // the ref drops that late blur instead of saving a second time.
  const [isPricing, setIsPricing] = useState(false)
  const [priceVal, setPriceVal] = useState('')
  const priceInputRef = useRef<HTMLInputElement>(null)
  const priceClosedRef = useRef(false)
  // The text the field opened with. Leaving it alone keeps the row as it is, so
  // looking at an estimate doesn't turn it into the author's price.
  const priceOpenedWithRef = useRef('')
  const priceButtonRef = useRef<HTMLButtonElement>(null)
  // Set when a key closes the field. The input that had focus is gone then, and
  // without this nothing has focus, so a screen reader loses its place. A click
  // elsewhere keeps the focus it moved.
  const refocusPriceRef = useRef(false)
  useEffect(() => {
    if (!isPricing) {
      if (refocusPriceRef.current) priceButtonRef.current?.focus()
      refocusPriceRef.current = false
      return
    }
    priceInputRef.current?.focus()
    // Typing replaces the old price.
    priceInputRef.current?.select()
  }, [isPricing])

  // When enrichment last 429'd, hold retryAt (epoch ms) here so the retry
  // button can disable itself instead of immediately re-429ing. Sourced from
  // ingredient.error on mount/prop-change (the add path sets it via
  // getIngredientData); the edit path below sets it directly on a fresh 429.
  const rowRetryAt =
    ingredient && 'error' in ingredient && ingredient.error?.code === INGREDIENT_RATE_LIMIT_CODE
      ? ingredient.error.retryAt
      : undefined
  const hitDailyLimit =
    !!ingredient &&
    'error' in ingredient &&
    ingredient.error?.code === INGREDIENT_DAILY_LIMIT_CODE
  const [isRateLimited, setIsRateLimited] = useState(
    () => !!rowRetryAt && rowRetryAt > Date.now()
  )
  // Re-sync when the row's error changes (e.g. a fresh 429 on retry/edit) and
  // self-clear once retryAt passes, so the button re-enables without any
  // outside trigger.
  useEffect(() => {
    if (!rowRetryAt || rowRetryAt <= Date.now()) {
      setIsRateLimited(false)
      return
    }
    setIsRateLimited(true)
    const timer = setTimeout(() => setIsRateLimited(false), rowRetryAt - Date.now())
    return () => clearTimeout(timer)
  }, [rowRetryAt])

  const renderIngredientText = () => {
    if (typeof ingredient !== 'undefined' && 'parsedIngredient' in ingredient) {
      return <IngredientItemText parsed={ingredient.parsedIngredient} />
    }
    return null
  }
  const handleIngrClick = () => {
    // A genuine blur-away submit leaves the suppress flag set: focus has
    // already left the input by the time handleEditSubmit runs, so its
    // trailing self-blur() no-ops on the already-blurred element (no event)
    // and never consumes the flag. Reset on edit-entry so stale suppression
    // can't swallow the next session's genuine blur-away.
    suppressNextBlurSubmitRef.current = false
    setIsEditing(true)
  }
  const editIngredient = (id: string, updatedItem: IngredientsType) => {
    setIngredients(prev =>
      prev.map(instr => (instr.id === id ? { ...updatedItem, id } : instr))
    )
  }
  const handleEditSubmit = async () => {
    // Re-entry guard: a second call (rapid double-Enter, or a genuine
    // blur-away that races the pending enrichment await below) while a
    // submit is already in flight is dropped. Set before any await so it's
    // already true for the entire pending window — see isSubmittingRef above.
    if (isSubmittingRef.current) return
    isSubmittingRef.current = true
    try {
      const value = editedVal.trim()
      if (!value || !ingredient) {
        // A blank edit keeps the row as it was.
        setEditedVal(rowText)
        refocusRowRef.current = document.activeElement === editInputRef.current
        setIsEditing(false)
        return
      }

      const isLabel = 'label' in ingredient
      const isChanged = value !== rowText

      // The same cap as adding a row. Past it, every draft save and the publish
      // itself fail on the server. The editor stays open so the text isn't lost.
      if (!isLabel && isChanged && value.length > INGREDIENT_MAX_LENGTH) {
        toast.error(`An ingredient cannot exceed ${INGREDIENT_MAX_LENGTH} characters.`)
        return
      }
      if (isLabel && isChanged && value.length > LABEL_MAX_LENGTH) {
        toast.error(`A section label cannot exceed ${LABEL_MAX_LENGTH} characters.`)
        return
      }

      if (isLabel && isChanged) {
        editIngredient(ingredient.id, { label: value, id: ingredient.id })
      } else if (!isLabel && isChanged) {
        const id = ingredient.id
        const isCurrent = startLookup(id)
        setItemStatus(id, 'loading')
        try {
          // Same timeout/exit guard as the add path: getIngredientData soft-fails
          // but can't protect against a request that never settles, so race it
          // against a wall clock.
          const ingredientDataRes = await withTimeout(
            RecipeAPI.getIngredientData(value)
          )
          if (!isCurrent()) return
          const settled = carryAuthorPrice(ingredient, ingredientDataRes)
          editIngredient(id, settled)
          const rowError = 'error' in settled ? settled.error : undefined
          setItemStatus(id, rowError ? 'error' : null)
          // Same honest-messaging branch as the add path: a 429 is a distinct,
          // expected condition, not a generic miss, so it gets its own toast
          // instead of silently landing on the row.
          if (rowError?.code === INGREDIENT_RATE_LIMIT_CODE) {
            toast.error(
              `"${value}" hit the ingredient lookup limit — wait a moment before retrying.`
            )
          } else if (rowError?.code === INGREDIENT_DAILY_LIMIT_CODE) {
            toast.error(rowError.message, { id: INGREDIENT_DAILY_LIMIT_CODE })
          }
        } catch (err: unknown) {
          if (!isCurrent()) return
          const timedOut = err instanceof IngredientEnrichTimeoutError
          // The lookup failed, not the edit: the row takes the new text, and the
          // old text's price goes with it.
          editIngredient(
            id,
            carryAuthorPrice(ingredient, {
              parsedIngredient: parseIngredientString(value),
              ingredientData: null,
              id,
            })
          )
          setItemStatus(id, 'error')
          toast.error(
            timedOut
              ? `"${value}" is taking too long to look up — kept without nutrition data. Retry or edit it.`
              : `Couldn't fetch data for "${value}" — kept without it. Retry or edit it.`
          )
        }
      }

      setEditedVal(value)
      setIsEditing(false)
      refocusRowRef.current = document.activeElement === editInputRef.current
      suppressNextBlurSubmitRef.current = true
      editInputRef?.current?.blur()
    } finally {
      isSubmittingRef.current = false
    }
  }

  const openPriceEditor = () => {
    const cents = ingredient ? ingredientPriceCents(ingredient) : null
    const text = cents === null ? '' : dollars(cents)
    setPriceVal(text)
    priceOpenedWithRef.current = text
    priceClosedRef.current = false
    setIsPricing(true)
  }

  const closePriceEditor = (byKeyboard: boolean) => {
    priceClosedRef.current = true
    refocusPriceRef.current = byKeyboard
    setIsPricing(false)
  }

  // Writes the author's price onto the row. Left empty, it undoes the author's
  // price instead, and an estimate they never touched stays.
  //
  // Text that isn't a price keeps the field open on Enter, so the author can
  // fix it. On blur it closes without saving instead: pulling focus back would
  // trap a keyboard user, since Tab would land right back in the field.
  const savePrice = (fromBlur: boolean) => {
    if (priceClosedRef.current || !ingredient || !('parsedIngredient' in ingredient)) return
    const id = ingredient.id
    const raw = priceVal.trim()
    const cents = raw === '' ? null : parseAuthorPrice(raw)
    // "3" over "3.00" is no change either.
    if (
      raw === priceOpenedWithRef.current ||
      (cents !== null && cents === parseAuthorPrice(priceOpenedWithRef.current))
    ) {
      closePriceEditor(!fromBlur)
      return
    }
    if (raw !== '' && cents === null) {
      toast.error(
        fromBlur
          ? 'That price wasn\'t saved. Enter a price from $0 to $500, like 1.25.'
          : 'Enter a price from $0 to $500, like 1.25.'
      )
      if (fromBlur) closePriceEditor(false)
      return
    }
    const settle = (row: typeof ingredient) =>
      cents === null ? withoutAuthorPrice(row) : withAuthorPrice(row, cents)
    setIngredients(prev =>
      prev.map(item =>
        item.id === id && 'parsedIngredient' in item ? settle(item) : item
      )
    )
    setItemStatus(id, settle(ingredient).ingredientData ? null : 'error')
    closePriceEditor(!fromBlur)
  }

  // Wired to FormInput's onBlur. Genuine blur-away (clicking elsewhere while
  // editing) should still submit; the blur() handleEditSubmit triggers on
  // itself should not resubmit — see suppressNextBlurSubmitRef above. A blur
  // that lands while a submit is already pending (isSubmittingRef) is also
  // dropped rather than firing a second submit; the in-flight submit's own
  // post-await tail (setIsEditing(false), etc.) is what exits edit mode, so
  // dropping this blur doesn't leave the row stuck open.
  const handleBlur = () => {
    if (suppressNextBlurSubmitRef.current) {
      suppressNextBlurSubmitRef.current = false
      return
    }
    if (isSubmittingRef.current) return
    handleEditSubmit()
  }

  if (!ingredient) return null

  const isParsed = 'parsedIngredient' in ingredient
  const price = priceDisplay(ingredient)
  const ingredientLine = isParsed ? ingredient.parsedIngredient.originalIngredientString : ''
  const priceAmount = isParsed ? priceFieldAmount(ingredient.parsedIngredient) : ''
  const estimate = isParsed ? estimateOf(ingredient.ingredientData) : undefined

  return (
    <div
      ref={provided?.innerRef}
      className={`ingredients-container item ingredient-row ${
        snapshot?.isDragging ? 'dragging' : ''
      } ${errored ? 'errored' : ''}`}
      {...provided?.draggableProps}
    >
      {/* Always-visible drag handle (the only drag target, so the row text
          stays click-to-edit). Reorder is available any time — no mode. */}
      <div
        className='drag-handle'
        aria-label='Drag to reorder'
        {...provided?.dragHandleProps}
      >
        <DragIcon className='icon' />
      </div>

      {isEditing ? null : isParsed ? (
        <button ref={rowButtonRef} className='item-btn' onClick={handleIngrClick}>
          <div className='img-container'>
            {loading ? (
              <Skeleton className='img' baseColor={skeletonColor} />
            ) : (
              <>
                {ingredient?.ingredientData?.imagePath ? (
                  <img
                    className='img'
                    src={ingredient.ingredientData.imagePath}
                    alt=''
                  />
                ) : (
                  <ShoppingBasketIcon className='img no-img' />
                )}
              </>
            )}
          </div>
          {/* Optimistic: the parsed text is available locally, so show it
              immediately even while enrichment (image/price) is still loading. */}
          <div className='text-container'>{renderIngredientText()}</div>
        </button>
      ) : (
        <button
          ref={rowButtonRef}
          className='label-text-container'
          onClick={handleIngrClick}
        >
          <h4 className='text'>{ingredient.label}</h4>
        </button>
      )}

      {!isEditing && isParsed && errored && !loading && !isPricing && (
        <button
          type='button'
          className='ingr-retry'
          aria-label='Retry ingredient lookup'
          title={
            isRateLimited
              ? 'Rate limited — please wait a moment before retrying'
              : hitDailyLimit
                ? 'Today’s lookup limit is reached. Retry tomorrow'
                : "Couldn't fetch nutrition data — retry"
          }
          disabled={isRateLimited}
          onClick={e => {
            e.stopPropagation()
            if (isRateLimited) return
            retryIngredient(ingredient.id)
          }}
        >
          <AlertCircleIcon className='icon warn' />
          <RotateCwIcon className='icon retry' />
        </button>
      )}

      {!isEditing && isParsed && isPricing && (
        <span className='ingr-price-edit'>
          {priceAmount && <span className='amount'>{priceAmount}</span>}
          <span className='currency' aria-hidden='true'>
            $
          </span>
          <input
            ref={priceInputRef}
            type='text'
            inputMode='decimal'
            className='ingr-price-input'
            aria-label={`Price in dollars for ${ingredientLine}`}
            placeholder={estimate ? dollars(estimate.totalPriceUSACents) : '0.00'}
            value={priceVal}
            onChange={e => setPriceVal(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                savePrice(false)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                closePriceEditor(true)
              }
            }}
            onBlur={() => savePrice(true)}
          />
        </span>
      )}

      {!isEditing && isParsed && !isPricing && !loading && (
        <button
          ref={priceButtonRef}
          type='button'
          className={`ingr-price ${price.kind}`}
          title={price.title}
          // The visible text doesn't say which ingredient, and a list of
          // identical button names is useless to a screen-reader user. The title
          // is read after this as the button's description.
          aria-label={
            price.kind === 'none'
              ? `Add a price for ${ingredientLine}`
              : `${price.text} for ${ingredientLine}${PRICE_KIND_NAMES[price.kind]}. Change it`
          }
          onClick={e => {
            e.stopPropagation()
            openPriceEditor()
          }}
        >
          {price.kind === 'none' ? price.text : <span className='value'>{price.text}</span>}
          {price.kind === 'estimate' && <span className='est'>est</span>}
        </button>
      )}

      {/* Holds the price's place while the lookup runs. */}
      {!isEditing && isParsed && !errored && !isPricing && loading && (
        <span className='ingr-price na' />
      )}

      <button
        className='ingr-remove'
        aria-label='Remove ingredient'
        data-remove-row
        onKeyDown={ignoreHeldKey}
        onClick={e => {
          e.stopPropagation()
          focusNextRemove(e.currentTarget)
          removeIngredient(ingredient.id)
        }}
      >
        <CloseIcon className='icon' />
      </button>

      {isEditing && !snapshot?.isDragging && (
        <div className='edit-input'>
          <FormInput
            size='compact'
            val={editedVal}
            setVal={setEditedVal}
            inputRef={editInputRef}
            ariaLabel='Edit ingredient'
            onBlur={handleBlur}
            onEnter={handleEditSubmit}
          />
          {loading && (
            <div className='loading-indicator'>
              <TailSpin
                height='20'
                width='20'
                color={spinnerColor}
                ariaLabel='loading'
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default IngredientItem
