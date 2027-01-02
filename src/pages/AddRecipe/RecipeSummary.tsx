import React, { FC } from 'react'
import { TailSpin } from 'src/Components/TailSpin/TailSpin'
import { LiveNutrition } from 'src/pages/AddRecipe/useLiveNutrition'
import { RecipeFormErrors } from 'src/pages/AddRecipe/recipeFormValidation'

type CostProps = {
  // Cents per serving, or null while there's no servings count or no price.
  cents: number | null
  missingPrices: number
  needsServings: boolean
  onFix: () => void
}

// The cost of a serving, and the one thing that would make it right.
export const Cost: FC<CostProps> = ({ cents, missingPrices, needsServings, onFix }) => (
  <div className='cr-cost'>
    <span className='amount'>
      <strong className={cents === null ? 'none' : ''}>
        {cents === null ? '–' : `$${(cents / 100).toFixed(2)}`}
      </strong>{' '}
      per serving
    </span>
    {(needsServings || missingPrices > 0) && (
      <button type='button' className='cr-chip-warning' onClick={onFix}>
        {needsServings
          ? 'Add servings'
          : `${missingPrices} price${missingPrices === 1 ? '' : 's'} missing`}
      </button>
    )}
  </div>
)

const grams = (n: number) => `${Math.round(n).toLocaleString('en-US')}g`

export const Nutrition: FC<LiveNutrition> = ({ facts, counted, lines }) => (
  <div className='cr-nutrition'>
    <dl aria-label='Nutrition per serving'>
      {[
        ['cal', facts && Math.round(facts.calories).toLocaleString('en-US')],
        ['protein', facts && grams(facts.protein)],
        ['carbs', facts && grams(facts.carbs)],
        ['fat', facts && grams(facts.fat)],
      ].map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? '–'}</dd>
        </div>
      ))}
    </dl>
    {facts && counted < lines && (
      <p>
        Nutrition counts {counted} of {lines} ingredients
      </p>
    )}
  </div>
)

// Every field that can stop a publish, in page order, as the list by Publish
// names it. `control` is what its name takes the author to.
const FIELDS: { key: keyof RecipeFormErrors; name: string; control: string }[] = [
  { key: 'title', name: 'Recipe name', control: '#recipe-name' },
  { key: 'description', name: 'Description', control: '#recipe-description' },
  { key: 'servings', name: 'Servings', control: '#recipe-servings' },
  { key: 'prepTime', name: 'Prep time', control: '#recipe-prep' },
  { key: 'cookTime', name: 'Cook time', control: '#recipe-cook' },
  { key: 'image', name: 'Photo', control: '.cr-photo input[type=file]' },
  { key: 'ingredients', name: 'Ingredients', control: '[aria-label="Add ingredients"]' },
  { key: 'instructions', name: 'Instructions', control: '[aria-label="Add steps"]' },
  { key: 'mealType', name: 'Meal type', control: '#meal-types button' },
]
const NAMED_AT_ONCE = 3

const goTo = (control: string) => {
  const target = document.querySelector<HTMLElement>(`.add-recipe-page ${control}`)
  target?.focus({ preventScroll: true })
  // The file box is invisible, so center the frame around it.
  ;(target?.closest('.cr-photo') ?? target)?.scrollIntoView({ block: 'center' })
}

export const StillNeeded: FC<{ errors: RecipeFormErrors }> = ({ errors }) => {
  const needed = FIELDS.filter(({ key }) => errors[key])
  // "and 1 more" takes as much room as the name it hides.
  const named = needed.length > NAMED_AT_ONCE + 1 ? needed.slice(0, NAMED_AT_ONCE) : needed
  return (
    <p className='cr-needed' role='status'>
      {needed.length > 0 && (
        <>
          Still needed:{' '}
          {named.map(({ key, name, control }, i) => (
            <React.Fragment key={key}>
              {i > 0 && ', '}
              <button type='button' onClick={() => goTo(control)}>
                {name}
              </button>
            </React.Fragment>
          ))}
          {named.length < needed.length && ` and ${needed.length - named.length} more`}
        </>
      )}
    </p>
  )
}

type PublishProps = {
  label: string
  loading: boolean
  buttonRef: React.Ref<HTMLButtonElement>
  onPublish: () => void
  // Edit mode only.
  onCancel?: () => void
}

export const Publish: FC<PublishProps> = ({ label, loading, buttonRef, onPublish, onCancel }) => (
  <div className='cr-publish'>
    <button
      type='button'
      ref={buttonRef}
      className='btn btn--primary'
      disabled={loading}
      aria-busy={loading}
      aria-label={loading ? 'Saving the recipe' : undefined}
      onClick={onPublish}
    >
      {loading ? (
        <TailSpin height='22' width='22' color='white' ariaLabel='' />
      ) : (
        label
      )}
    </button>
    {onCancel && (
      <button type='button' className='btn btn--ghost' disabled={loading} onClick={onCancel}>
        Cancel
      </button>
    )}
  </div>
)
