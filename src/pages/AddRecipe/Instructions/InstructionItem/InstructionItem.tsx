import { CloseIcon, DragIcon } from 'src/Components/icons'
import React, { Dispatch, FC, SetStateAction, useEffect, useRef, useState } from 'react'
import { DraggableProvided, DraggableStateSnapshot } from '@hello-pangea/dnd'
import { InstructionsType } from 'types'
import {
  focusNextRemove,
  ignoreHeldKey,
} from 'src/pages/AddRecipe/ListComponents/focusNextRemove'
import './InstructionItem.scss'
import '../../ListComponents/Item.scss'
import RecipeFormTextArea from 'src/pages/AddRecipe/RecipeFormTextArea'
import { INSTRUCTION_MAX_LENGTH } from 'src/util/recipeLimits'

type InstructionItemProps = {
  instruction: InstructionsType
  provided?: DraggableProvided
  snapshot?: DraggableStateSnapshot
  removeInstruction: (id: string) => void
  setInstructions: Dispatch<SetStateAction<InstructionsType[]>>
}

const InstructionItem: FC<InstructionItemProps> = ({
  instruction,
  provided,
  snapshot,
  removeInstruction,
  setInstructions,
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const textAreaRef = useRef<HTMLTextAreaElement>(null)
  const rowButtonRef = useRef<HTMLButtonElement>(null)
  // Mirrors IngredientItem: the editor is only on the page while it's open, and
  // the row takes focus back when it closes with focus inside.
  const refocusRowRef = useRef(false)
  useEffect(() => {
    if (isEditing) textAreaRef.current?.focus()
    else if (refocusRowRef.current) rowButtonRef.current?.focus({ preventScroll: true })
    refocusRowRef.current = false
  }, [isEditing])
  const [editedVal, setEditedVal] = useState(() => {
    if ('label' in instruction) return instruction.label
    return instruction.content
  })
  // handleEditSubmit ends by programmatically blur()-ing the textarea (so a
  // keyboard Enter-submit also exits edit mode visually). That blur()
  // synchronously re-fires the same RecipeFormTextArea's onBlur, which is
  // also wired to submit — without a guard, every Enter-submit double-invokes
  // handleEditSubmit against the same stale closed-over editedVal/instruction
  // (duplicate, idempotent setInstructions call). This ref is flipped
  // immediately before the self-triggered blur() and consumed by handleBlur
  // below, so only a genuine user blur (click-away while editing) reaches
  // handleEditSubmit a second time. Mirrors the identical fix in
  // IngredientItem.tsx (V6, #287).
  const suppressNextBlurSubmitRef = useRef(false)

  const handleInstrClick = () => {
    // A genuine blur-away submit leaves the suppress flag set: focus has
    // already left the textarea by the time handleEditSubmit runs, so its
    // trailing self-blur() no-ops on the already-blurred element (no event)
    // and never consumes the flag. Reset on edit-entry so stale suppression
    // can't swallow the next session's genuine blur-away.
    suppressNextBlurSubmitRef.current = false
    setIsEditing(true)
  }
  const editInstruction = (id: string, updatedItem: InstructionsType) => {
    setInstructions(prev =>
      prev.map(instr => (instr.id === id ? updatedItem : instr))
    )
  }
  const handleEditSubmit = () => {
    const value = editedVal.trim()
    if (value) {
      editInstruction(
        instruction.id,
        'label' in instruction
          ? { ...instruction, label: value }
          : { ...instruction, content: value }
      )
      setEditedVal(value)
    } else {
      // A blank edit keeps the row as it was.
      setEditedVal('label' in instruction ? instruction.label : instruction.content)
    }
    refocusRowRef.current = document.activeElement === textAreaRef.current
    suppressNextBlurSubmitRef.current = true
    textAreaRef.current?.blur()
    setIsEditing(false)
  }

  // Wired to RecipeFormTextArea's onBlur. Genuine blur-away (clicking
  // elsewhere while editing) should still submit; the blur() handleEditSubmit
  // triggers on itself should not resubmit — see suppressNextBlurSubmitRef
  // above.
  const handleBlur = () => {
    if (suppressNextBlurSubmitRef.current) {
      suppressNextBlurSubmitRef.current = false
      return
    }
    handleEditSubmit()
  }

  const isContent = 'content' in instruction

  return (
    <div
      ref={provided?.innerRef}
      className={`instructions-container item instruction-row ${
        snapshot?.isDragging ? 'dragging' : ''
      }`}
      {...provided?.draggableProps}
    >
      {/* Always-visible drag handle (the only drag target, so clicking the step
          text still opens inline edit). Reorder any time — no mode. */}
      <div
        className='drag-handle'
        aria-label='Drag to reorder'
        {...provided?.dragHandleProps}
      >
        <DragIcon className='icon' />
      </div>

      {isEditing ? null : isContent ? (
        <button ref={rowButtonRef} className='item-btn' onClick={handleInstrClick}>
          <div className='index'>{instruction.index}</div>
          <div className='content'>{instruction.content}</div>
        </button>
      ) : (
        <button
          ref={rowButtonRef}
          className='label-text-container'
          onClick={handleInstrClick}
        >
          <h4 className='text'>{instruction.label}</h4>
        </button>
      )}

      <button
        className='instr-remove'
        aria-label='Remove step'
        data-remove-row
        onKeyDown={ignoreHeldKey}
        onClick={e => {
          e.stopPropagation()
          focusNextRemove(e.currentTarget)
          removeInstruction(instruction.id)
        }}
      >
        <CloseIcon className='icon' />
      </button>

      {isEditing && !snapshot?.isDragging && (
        <div className='text-area-container edit-input'>
          <RecipeFormTextArea
            val={editedVal}
            setVal={setEditedVal}
            textAreaRef={textAreaRef}
            ariaLabel='Edit step'
            onBlur={handleBlur}
            onEnter={handleEditSubmit}
            smallTextArea={true}
            characterLimit={INSTRUCTION_MAX_LENGTH}
          />
        </div>
      )}
    </div>
  )
}

export default InstructionItem
