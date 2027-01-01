import React, { FC } from 'react'
import { MAX_SERVINGS } from 'src/util/recipeLimits'
import Field, { errorId } from 'src/pages/AddRecipe/fields/Field'

type ServingsFieldProps = {
  // The text as typed. It's turned into a number when the recipe is saved.
  servings: string
  setServings: (value: string) => void
  error?: string
}

const isServings = (text: string) =>
  text === '' || (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_SERVINGS)

// A change that wouldn't be a whole number from 1 to 1,000 is refused outright.
// Keeping only its digits would turn "1.5" into 15 servings.
const ServingsField: FC<ServingsFieldProps> = ({ servings, setServings, error }) => (
  <Field label='Servings' htmlFor='recipe-servings' error={error}>
    <input
      id='recipe-servings'
      className='cr-box'
      type='text'
      inputMode='numeric'
      autoComplete='off'
      required
      value={servings}
      onChange={e => {
        const text = e.target.value.trim()
        if (isServings(text)) setServings(text.replace(/^0+/, ''))
      }}
      aria-invalid={!!error || undefined}
      aria-describedby={error ? errorId('recipe-servings') : undefined}
    />
  </Field>
)

export default ServingsField
