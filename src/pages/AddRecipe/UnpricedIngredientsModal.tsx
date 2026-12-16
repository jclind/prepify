import React, { FC } from 'react'
import { ShoppingBasketIcon } from 'src/Components/icons'
import PublishWarningModal, {
  IngredientMarker,
} from 'src/pages/AddRecipe/PublishWarningModal'

type UnpricedIngredientsModalProps = {
  // The typed lines of the rows with no price. Null keeps the modal closed.
  lines: string[] | null
  isEditMode: boolean
  onAddPrices: () => void
  onPublishAnyway: () => void
  onAfterClose: () => void
}

// Asked at publish when some rows have no price. Each one adds $0 to the
// per-serving price, and the recipe page shows only that total, so without this
// an author can publish a cost that looks too cheap and never find out why.
const UnpricedIngredientsModal: FC<UnpricedIngredientsModalProps> = ({
  lines,
  isEditMode,
  onAddPrices,
  onPublishAnyway,
  onAfterClose,
}) => (
  <PublishWarningModal
    rows={
      lines &&
      lines.map(text => ({
        marker: (
          <IngredientMarker>
            <ShoppingBasketIcon aria-hidden='true' />
          </IngredientMarker>
        ),
        text,
      }))
    }
    heading={
      lines?.length === 1
        ? '1 ingredient has no price'
        : `${lines?.length ?? 0} ingredients have no price`
    }
    contentLabel='Some ingredients have no price'
    secondary={{ label: 'Add prices', onClick: onAddPrices }}
    primary={{
      label: isEditMode ? 'Save anyway' : 'Publish anyway',
      onClick: onPublishAnyway,
    }}
    onClose={onAddPrices}
    onAfterClose={onAfterClose}
  >
    The cost per serving leaves these out, so it will look lower than it is.
    Select "add price" on a row to fill one in. A row whose lookup failed needs a
    retry first.
  </PublishWarningModal>
)

export default UnpricedIngredientsModal
