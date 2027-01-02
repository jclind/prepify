import React, { FC, Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { parseIngredientString } from '@jclind/ingredient-parser'
import { v4 as uuidv4 } from 'uuid'
import { IngredientsType } from 'types'
import { AlertCircleIcon, PlusIcon } from 'src/Components/icons'
import { carryAuthorPrice, withAuthorPrice, withoutAuthorPrice } from 'src/util/authorPrice'
import { isUnpricedIngredient } from 'src/util/unpricedIngredients'
import { INGREDIENT_MAX_LENGTH, MAX_INGREDIENTS } from 'src/util/recipeLimits'
import { IngredientStatus } from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'
import IngredientItem, { ingredientName } from 'src/pages/AddRecipe/Ingredients/IngredientItem'
import { useIngredientLookups } from 'src/pages/AddRecipe/Ingredients/useIngredientLookups'
import AddBox, { AddBoxHandle } from 'src/pages/AddRecipe/lists/AddBox'
import NewSection from 'src/pages/AddRecipe/lists/NewSection'
import { DragHandle, MoveButtons, RemoveButton } from 'src/pages/AddRecipe/lists/RowControls'
import { readLines } from 'src/pages/AddRecipe/lists/splitLines'
import UndoNotice from 'src/pages/AddRecipe/lists/UndoNotice'
import { useReorder } from 'src/pages/AddRecipe/lists/useReorder'
import { useRowUndo } from 'src/pages/AddRecipe/lists/useRowUndo'
import '../../lists/lists.scss'

export type IngredientListHandle = AddBoxHandle & {
  // Opens the price box of the first row without a price.
  priceNext: () => void
}

type IngredientsContainerProps = {
  ingredients: IngredientsType[]
  setIngredients: React.Dispatch<React.SetStateAction<IngredientsType[]>>
  // Per-row lookup state, owned by useRecipeForm so publishing can wait for it.
  statusById: Record<string, IngredientStatus>
  setItemStatus: (id: string, status: IngredientStatus | null) => void
  // What's typed in the add box. The form owns it, so it's part of the draft.
  text: string
  setText: (text: string) => void
  // A draft was loaded into the list. Its rows without a price get looked up.
  resumed?: boolean
  invalid?: boolean
  describedBy?: string
  handleRef?: Ref<IngredientListHandle>
}

const IngredientsContainer: FC<IngredientsContainerProps> = ({
  ingredients,
  setIngredients,
  statusById,
  setItemStatus,
  text,
  setText,
  resumed = false,
  invalid,
  describedBy,
  handleRef,
}) => {
  // The list as of the last render, for callbacks that mustn't change with it.
  const ingredientsRef = useRef(ingredients)
  ingredientsRef.current = ingredients
  const statusRef = useRef(statusById)
  statusRef.current = statusById
  const addBoxRef = useRef<AddBoxHandle>(null)
  const [pricingId, setPricingId] = useState<string | null>(null)
  const [namingSection, setNamingSection] = useState(false)
  const [restoredId, setRestoredId] = useState<string | null>(null)

  const lookUp = useIngredientLookups(ingredientsRef, setIngredients, setItemStatus)
  const { undo, noteRemoved, noteAdded, takeBack } = useRowUndo(
    ingredients,
    setIngredients,
    MAX_INGREDIENTS
  )
  const reorder = useReorder(ingredients, setIngredients, ingredientName)
  const { listRef, sorting, setSorting, draggingId, handleProps, rowProps, moveBy } = reorder

  // The row shows at once with its text, and the price comes in after.
  const addLines = (lines: string[]) => {
    const rows = readLines(lines).map(
      ({ text, label }): IngredientsType =>
        label
          ? { id: uuidv4(), label }
          : { id: uuidv4(), parsedIngredient: parseIngredientString(text), ingredientData: null }
    )
    setIngredients(prev => [...prev, ...rows])
    // Before the lookups start, so they find their rows.
    ingredientsRef.current = [...ingredientsRef.current, ...rows]
    rows.forEach(row => {
      if (!('label' in row)) lookUp(row.id, ingredientName(row))
    })
    noteAdded(rows, 'ingredient')
  }

  const editRow = useCallback(
    (id: string, value: string) => {
      const row = ingredientsRef.current.find(ingr => ingr.id === id)
      if (!row) return
      const edited: IngredientsType =
        'label' in row
          ? { id, label: value }
          : carryAuthorPrice(row, {
              id,
              parsedIngredient: parseIngredientString(value),
              ingredientData: null,
            })
      setIngredients(prev => prev.map(ingr => (ingr.id === id ? edited : ingr)))
      if (!('label' in edited)) lookUp(id, value)
    },
    [lookUp, setIngredients]
  )

  const retryRow = useCallback(
    (id: string) => {
      const row = ingredientsRef.current.find(ingr => ingr.id === id)
      if (row && !('label' in row)) lookUp(id, ingredientName(row))
    },
    [lookUp]
  )

  const priceRow = useCallback(
    (id: string, cents: number | null) => {
      const settle = (row: IngredientsType) =>
        'label' in row
          ? row
          : cents === null
            ? withoutAuthorPrice(row)
            : withAuthorPrice(row, cents)
      setIngredients(prev => prev.map(ingr => (ingr.id === id ? settle(ingr) : ingr)))
      const row = ingredientsRef.current.find(ingr => ingr.id === id)
      const settled = row && settle(row)
      const hasData = !!settled && 'ingredientData' in settled && !!settled.ingredientData
      setItemStatus(id, hasData ? null : 'error')
    },
    [setIngredients, setItemStatus]
  )

  const removeRow = (row: IngredientsType) => {
    noteRemoved(ingredients, row.id, ingredientName(row))
    setIngredients(prev => prev.filter(ingr => ingr.id !== row.id))
    setItemStatus(row.id, null)
  }

  const undoLast = () => {
    takeBack()
    // Its lookup was dropped with the row.
    if (undo?.kind === 'removed' && 'parsedIngredient' in undo.row && !undo.row.ingredientData) {
      ingredientsRef.current = [...ingredientsRef.current, undo.row]
      lookUp(undo.row.id, ingredientName(undo.row))
    }
    setRestoredId(undo?.kind === 'removed' ? undo.row.id : null)
    if (undo?.kind === 'added') addBoxRef.current?.focus()
  }
  // The Undo button goes away when it's used, so the row it restored takes focus.
  useEffect(() => {
    if (!restoredId) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-row="${restoredId}"] .cr-row-text`)
      ?.focus({ preventScroll: true })
    setRestoredId(null)
  }, [restoredId, listRef])

  const addSection = () => {
    // Typed text belongs above the new section, not below it.
    if (addBoxRef.current?.add() !== 'kept') setNamingSection(true)
  }

  // A draft saved while a price was loading, or with text still in the add box,
  // has rows that never got one.
  useEffect(() => {
    if (!resumed) return
    ingredientsRef.current.forEach(row => {
      if (!('parsedIngredient' in row) || row.ingredientData) return
      // Added while the draft loaded, so its lookup is already running.
      if (statusRef.current[row.id] === 'loading') return
      const retryAt = 'error' in row ? row.error?.retryAt : undefined
      if (!retryAt || retryAt <= Date.now()) lookUp(row.id, ingredientName(row))
    })
  }, [resumed, lookUp])

  useImperativeHandle(handleRef, () => ({
    add: () => addBoxRef.current?.add() ?? 'empty',
    focus: () => addBoxRef.current?.focus(),
    priceNext: () => {
      const row = ingredients.find(
        ingr => isUnpricedIngredient(ingr) && statusById[ingr.id] !== 'loading'
      )
      if (!row) return
      // The price boxes are hidden while rows are being sorted.
      setSorting(false)
      setPricingId(row.id)
      listRef.current
        ?.querySelector(`[data-row="${row.id}"]`)
        ?.scrollIntoView({ block: 'center' })
    },
  }))

  const isFull = ingredients.length >= MAX_INGREDIENTS
  // The notice sits where the row was: after the row it followed, or at the end
  // when that one is gone too.
  const undoAfter =
    undo?.kind === 'removed' && undo.afterId !== null
      ? (ingredients.find(row => row.id === undo.afterId) ?? ingredients[ingredients.length - 1])?.id
      : undefined
  const removedNotice = undo?.kind === 'removed' && (
    <li key='undo'>
      <UndoNotice text={undo.text} onUndo={undoLast} />
    </li>
  )

  return (
    <div data-list>
      <div className='cr-section-head'>
        <h2 id='section-ingredients'>
          Ingredients{invalid && <AlertCircleIcon aria-hidden='true' />}
        </h2>
        {ingredients.length > 1 && (
          <button type='button' className='cr-sort' aria-pressed={sorting} onClick={() => setSorting(!sorting)}>
            {sorting ? 'Done' : 'Reorder'}
          </button>
        )}
      </div>
      <ul className={`cr-rows ${sorting ? 'sorting' : ''}`} ref={listRef} {...reorder.dropProps}>
        {undo?.kind === 'removed' && !undoAfter && removedNotice}
        {ingredients.map((row, i) => (
          <React.Fragment key={row.id}>
            <li
              className={`cr-row ${'label' in row ? 'is-section' : ''} ${draggingId === row.id ? 'dragging' : ''}`}
              {...rowProps(row.id)}
            >
              <DragHandle name={ingredientName(row)} {...handleProps(row.id)} />
              <IngredientItem
                ingredient={row}
                status={statusById[row.id]}
                isPricing={pricingId === row.id}
                setPricing={setPricingId}
                onEdit={editRow}
                onPrice={priceRow}
                onRetry={retryRow}
              />
              {sorting && (
                <MoveButtons
                  name={ingredientName(row)}
                  isFirst={i === 0}
                  isLast={i === ingredients.length - 1}
                  onMove={(by, control) => moveBy(row.id, by, control)}
                />
              )}
              <RemoveButton name={ingredientName(row)} onRemove={() => removeRow(row)} />
            </li>
            {undoAfter === row.id && removedNotice}
          </React.Fragment>
        ))}
      </ul>
      {namingSection && (
        <NewSection
          onAdd={label =>
            setIngredients(prev =>
              prev.length < MAX_INGREDIENTS ? [...prev, { id: uuidv4(), label }] : prev
            )
          }
          onClose={byKey => {
            setNamingSection(false)
            if (byKey) addBoxRef.current?.focus()
          }}
        />
      )}
      <AddBox
        handleRef={addBoxRef}
        label='Add ingredients'
        placeholder='Type or paste ingredients'
        noun='ingredient'
        text={text}
        setText={setText}
        room={MAX_INGREDIENTS - ingredients.length}
        limit={MAX_INGREDIENTS}
        maxLength={INGREDIENT_MAX_LENGTH}
        invalid={invalid}
        describedBy={describedBy}
        onAdd={addLines}
      />
      <div className='cr-list-foot'>
        {!isFull && (
          <button type='button' className='cr-add-section' onClick={addSection}>
            <PlusIcon /> Add section
          </button>
        )}
        {undo?.kind === 'added' && <UndoNotice text={undo.text} onUndo={undoLast} />}
      </div>
      <p className='sr-only' role='status'>
        {reorder.moved}
      </p>
    </div>
  )
}

export default IngredientsContainer
