import React, { FC } from 'react'
import { ShoppingBasketIcon } from 'src/Components/icons'
import PublishWarningModal, {
  IngredientMarker,
  PublishWarningRow,
  StepMarker,
} from 'src/pages/AddRecipe/PublishWarningModal'
import { LeftoverText } from 'src/pages/AddRecipe/leftoverText'

type LeftoverTextModalProps = {
  // What's still typed in the add boxes. Null keeps the modal closed.
  leftover: LeftoverText | null
  // The number the instruction would get if it were added.
  nextStep: number
  isEditMode: boolean
  onClose: () => void
  onAfterClose: () => void
  onAdd: () => void
  onDiscard: () => void
}

const leftoverRows = (
  { ingredient, instruction }: LeftoverText,
  nextStep: number
) => {
  const rows: PublishWarningRow[] = []
  if (ingredient) {
    rows.push({
      marker: (
        <IngredientMarker>
          <ShoppingBasketIcon aria-hidden='true' />
          <span className='sr-only'>Ingredient</span>
        </IngredientMarker>
      ),
      text: ingredient,
    })
  }
  if (instruction) {
    rows.push({ marker: <StepMarker step={nextStep} />, text: instruction })
  }
  return rows
}

// Asked at publish when an add box still holds text. Only Enter moves it into
// the list, so without this the recipe goes out missing it and nothing says so.
const LeftoverTextModal: FC<LeftoverTextModalProps> = ({
  leftover,
  nextStep,
  isEditMode,
  onClose,
  onAfterClose,
  onAdd,
  onDiscard,
}) => {
  const rows = leftover && leftoverRows(leftover, nextStep)
  const several = !!rows && rows.length > 1
  return (
    <PublishWarningModal
      rows={rows}
      heading={`You didn't add ${several ? 'these' : 'this'}`}
      contentLabel="Text you didn't add"
      primary={{
        label: isEditMode ? 'Add and save' : 'Add and publish',
        onClick: onAdd,
      }}
      secondary={{
        label: `${isEditMode ? 'Save' : 'Publish'} without ${several ? 'them' : 'it'}`,
        onClick: onDiscard,
      }}
      onClose={onClose}
      onAfterClose={onAfterClose}
    />
  )
}

export default LeftoverTextModal
