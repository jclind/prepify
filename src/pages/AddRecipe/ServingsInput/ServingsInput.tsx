import React from 'react'
import FormInput from 'src/Components/Form/FormInput'
import { MAX_SERVINGS } from 'src/util/recipeLimits'

interface ServingSizeInputProps {
  // The raw field string (empty until the user types). Numeric coercion is the
  // caller's job at submit time (useRecipeForm's `Number(servings)`) — storing
  // the raw string keeps the field byte-identical to what was typed and avoids a
  // `number` type that's a lie for a DOM-string value.
  servings: string
  setServings: (value: string) => void
  invalid?: boolean
  describedBy?: string
}

const ServingSizeInput: React.FC<ServingSizeInputProps> = ({
  servings,
  setServings,
  invalid,
  describedBy,
}) => {
  const handleChange = (raw: string) => {
    const num = Number(raw)
    if (
      raw === '' ||
      (!isNaN(num) && num % 1 === 0 && num >= 1 && num <= MAX_SERVINGS)
    ) {
      // Store the raw string as typed; submit-time Number() does the coercion.
      setServings(raw)
    }
  }

  return (
    <FormInput
      size='compact'
      type='number'
      ariaLabel='Servings'
      required
      placeholder='How many does it make?'
      val={servings}
      setVal={handleChange}
      invalid={invalid}
      describedBy={describedBy}
    />
  )
}

export default ServingSizeInput
