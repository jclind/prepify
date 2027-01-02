import React, { FC, useState } from 'react'
import { servingsCount } from 'src/util/servingsCount'
import Field, { errorId } from 'src/pages/AddRecipe/fields/Field'
import { SERVINGS_RANGE } from 'src/pages/AddRecipe/recipeFormValidation'

type ServingsFieldProps = {
  // The text as typed. It's turned into a number when the recipe is saved.
  servings: string
  setServings: (value: string) => void
  error?: string
}

// Keeps whatever is typed and says when it isn't a whole number from 1 to 1,000.
// Refusing single keys would turn "1.5" into 15 servings.
const ServingsField: FC<ServingsFieldProps> = ({ servings, setServings, error }) => {
  const [isTyping, setIsTyping] = useState(false)
  const isWrong = servings.trim() !== '' && servingsCount(servings) === null
  const problem = isWrong && !isTyping ? SERVINGS_RANGE : error
  return (
    <Field label='Servings' htmlFor='recipe-servings' error={problem}>
      <input
        id='recipe-servings'
        className='cr-box'
        type='text'
        inputMode='numeric'
        autoComplete='off'
        required
        maxLength={20}
        value={servings}
        onFocus={() => setIsTyping(true)}
        onBlur={() => setIsTyping(false)}
        onChange={e => setServings(e.target.value)}
        aria-invalid={!!problem || undefined}
        aria-describedby={problem ? errorId('recipe-servings') : undefined}
      />
    </Field>
  )
}

export default ServingsField
