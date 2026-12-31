import React, { FC, Ref, useImperativeHandle, useRef, useState } from 'react'
import FormInput from 'src/Components/Form/FormInput'
import { INGREDIENT_MAX_LENGTH } from 'src/util/recipeLimits'
import { AddBoxHandle, goToBox } from 'src/pages/AddRecipe/leftoverText'

type IngredientsInputProps = {
  // Hands the raw entry to the container, which adds it optimistically and runs
  // enrichment. Fire-and-forget by design — the input clears immediately so the
  // user can keep typing while the row fills in.
  onAdd: (rawValue: string) => void
  addBoxRef?: Ref<AddBoxHandle>
}

const IngredientsInput: FC<IngredientsInputProps> = ({ onAdd, addBoxRef }) => {
  const [inputVal, setInputVal] = useState('')
  const [hint, setHint] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // True when the text was added.
  const handleAddIngredient = () => {
    // Empty / whitespace-only input: close the loop with a hint instead of
    // silently no-opping, and never add an empty row.
    const trimmed = inputVal.trim()
    if (!trimmed) {
      setHint('Enter an ingredient before adding it.')
      return false
    }
    // Mirror the server's per-ingredient cap (validateRecipeBounds) so an
    // over-long line is caught here with the same message, not bounced as a 400
    // after the user has moved on.
    if (trimmed.length > INGREDIENT_MAX_LENGTH) {
      setHint(`An ingredient cannot exceed ${INGREDIENT_MAX_LENGTH} characters.`)
      return false
    }

    setHint('')
    onAdd(trimmed)
    // Clear immediately — the ingredient is already in the list optimistically,
    // so the field is ready for the next entry without waiting on the network.
    setInputVal('')
    return true
  }

  useImperativeHandle(addBoxRef, () => ({
    text: inputVal.trim(),
    add: handleAddIngredient,
    clear: () => setInputVal(''),
    focus: () => goToBox(inputRef.current),
  }))

  return (
    <div className='input-container'>
      <FormInput
        size='compact'
        ariaLabel='Add an ingredient'
        placeholder='e.g. 2 cups rice, press Enter'
        val={inputVal}
        setVal={setInputVal}
        onEnter={handleAddIngredient}
        inputRef={inputRef}
      />
      {hint && (
        <div className='warning' role='status'>
          {hint}
        </div>
      )}
    </div>
  )
}

export default IngredientsInput
