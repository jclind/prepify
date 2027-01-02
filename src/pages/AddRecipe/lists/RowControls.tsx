import React, { ButtonHTMLAttributes, FC } from 'react'
import { ChevronDownIcon, CloseIcon, DragIcon } from 'src/Components/icons'
import { focusNextRemove, ignoreHeldKey } from 'src/pages/AddRecipe/lists/focusNextRemove'

export const DragHandle: FC<
  ButtonHTMLAttributes<HTMLButtonElement> & { name: string }
> = ({ name, ...props }) => (
  <button
    type='button'
    className='cr-grip'
    data-move='drag'
    aria-label={`Move ${name}. Drag, or use the up and down arrow keys`}
    {...props}
  >
    <DragIcon />
  </button>
)

type MoveButtonsProps = {
  name: string
  isFirst: boolean
  isLast: boolean
  onMove: (by: -1 | 1, control: string) => void
}

export const MoveButtons: FC<MoveButtonsProps> = ({ name, isFirst, isLast, onMove }) => (
  <>
    <button
      type='button'
      className='cr-move up'
      data-move='up'
      aria-label={`Move ${name} up`}
      disabled={isFirst}
      onClick={() => onMove(-1, 'up')}
    >
      <ChevronDownIcon />
    </button>
    <button
      type='button'
      className='cr-move'
      data-move='down'
      aria-label={`Move ${name} down`}
      disabled={isLast}
      onClick={() => onMove(1, 'down')}
    >
      <ChevronDownIcon />
    </button>
  </>
)

export const RemoveButton: FC<{ name: string; onRemove: () => void }> = ({
  name,
  onRemove,
}) => (
  <button
    type='button'
    className='cr-remove'
    aria-label={`Remove ${name}`}
    data-remove-row
    onKeyDown={ignoreHeldKey}
    onClick={e => {
      focusNextRemove(e.currentTarget)
      onRemove()
    }}
  >
    <CloseIcon />
  </button>
)
