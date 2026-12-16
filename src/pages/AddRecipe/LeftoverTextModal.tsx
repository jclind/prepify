import React, { FC } from 'react'
import PublishWarningModal from 'src/pages/AddRecipe/PublishWarningModal'
import { LeftoverText } from 'src/pages/AddRecipe/leftoverText'

type LeftoverTextModalProps = {
  // What's still typed in the add boxes. Null keeps the modal closed.
  leftover: LeftoverText | null
  isEditMode: boolean
  onClose: () => void
  onAdd: () => void
  onDiscard: () => void
}

const heading = ({ ingredient, instruction }: LeftoverText) => {
  if (ingredient && instruction) {
    return "You have an ingredient and an instruction you didn't add"
  }
  return ingredient
    ? "You have an ingredient you didn't add"
    : "You have an instruction you didn't add"
}

// Asked at publish when an add box still holds text. Only Enter moves it into
// the list, so without this the recipe goes out missing it and nothing says so.
const LeftoverTextModal: FC<LeftoverTextModalProps> = ({
  leftover,
  isEditMode,
  onClose,
  onAdd,
  onDiscard,
}) => {
  const lines = leftover
    ? [leftover.ingredient, leftover.instruction].filter(Boolean)
    : null
  const it = lines && lines.length > 1 ? 'them' : 'it'
  return (
    <PublishWarningModal
      lines={lines}
      heading={leftover ? heading(leftover) : ''}
      contentLabel="Text you didn't add"
      secondary={{
        label: `${isEditMode ? 'Save' : 'Publish'} without ${it}`,
        onClick: onDiscard,
      }}
      primary={{
        label: `Add ${it}`,
        onClick: onAdd,
      }}
      onClose={onClose}
      closeLabel='Go back'
    />
  )
}

export default LeftoverTextModal
