import React, { FC, Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import { v4 as uuidv4 } from 'uuid'
import { InstructionsType } from 'types'
import { AlertCircleIcon, PlusIcon } from 'src/Components/icons'
import { isStep, numberSteps } from 'src/util/numberSteps'
import {
  INSTRUCTION_MAX_LENGTH,
  LABEL_MAX_LENGTH,
  MAX_INSTRUCTIONS,
} from 'src/util/recipeLimits'
import StepRow from 'src/pages/AddRecipe/Instructions/StepRow'
import AddBox, { AddBoxHandle } from 'src/pages/AddRecipe/lists/AddBox'
import NewSection from 'src/pages/AddRecipe/lists/NewSection'
import { DragHandle, MoveButtons, RemoveButton } from 'src/pages/AddRecipe/lists/RowControls'
import RowText from 'src/pages/AddRecipe/lists/RowText'
import { readLines, splitLines } from 'src/pages/AddRecipe/lists/splitLines'
import UndoNotice from 'src/pages/AddRecipe/lists/UndoNotice'
import { useReorder } from 'src/pages/AddRecipe/lists/useReorder'
import { useRowUndo } from 'src/pages/AddRecipe/lists/useRowUndo'
import '../lists/lists.scss'

type InstructionsContainerProps = {
  instructions: InstructionsType[]
  setInstructions: React.Dispatch<React.SetStateAction<InstructionsType[]>>
  // What's typed in the add box. The form owns it, so it's part of the draft.
  text: string
  setText: (text: string) => void
  invalid?: boolean
  describedBy?: string
  handleRef?: Ref<AddBoxHandle>
}

const stepName = (row: InstructionsType) =>
  'label' in row ? row.label : `step ${row.index}`

const newStep = (content: string): InstructionsType => ({ id: uuidv4(), content, index: 0 })

const InstructionsContainer: FC<InstructionsContainerProps> = ({
  instructions,
  setInstructions,
  text,
  setText,
  invalid,
  describedBy,
  handleRef,
}) => {
  const addBoxRef = useRef<AddBoxHandle>(null)
  const instructionsRef = useRef(instructions)
  instructionsRef.current = instructions
  const textRef = useRef(text)
  textRef.current = text
  const [namingSection, setNamingSection] = useState(false)
  // The step to put the cursor in once it's on the page, and where in it.
  const [focusStep, setFocusStep] = useState<{ id: string; at: 'start' | 'end' } | null>(null)

  // Every change goes through here, so the steps are always 1, 2, 3.
  const setSteps = useCallback<typeof setInstructions>(
    update =>
      setInstructions(prev =>
        numberSteps(typeof update === 'function' ? update(prev) : update)
      ),
    [setInstructions]
  )
  const { undo, noteRemoved, noteAdded, takeBack } = useRowUndo(
    instructions,
    setSteps,
    MAX_INSTRUCTIONS
  )
  const reorder = useReorder(instructions, setSteps, stepName)
  const { listRef, sorting, setSorting, draggingId, handleProps, rowProps, moveBy } = reorder

  useEffect(() => {
    if (!focusStep) return
    const row = listRef.current?.querySelector(`[data-row="${focusStep.id}"]`)
    const box = row?.querySelector('textarea')
    const at = focusStep.at === 'start' ? 0 : (box?.value.length ?? 0)
    if (box) {
      box.focus()
      box.setSelectionRange(at, at)
    } else {
      row?.querySelector<HTMLElement>('.cr-row-text')?.focus()
    }
    setFocusStep(null)
  }, [focusStep, listRef])

  const addLines = (lines: string[]) => {
    const rows = readLines(lines).map(
      ({ text, label }): InstructionsType =>
        label ? { id: uuidv4(), label } : newStep(text)
    )
    setSteps(prev => [...prev, ...rows])
    noteAdded(rows, 'step')
  }

  const changeStep = useCallback(
    (id: string, content: string) =>
      setInstructions(prev => prev.map(row => (row.id === id ? { ...row, content } : row))),
    [setInstructions]
  )

  const splitStep = useCallback(
    (id: string, before: string, after: string) => {
      const list = instructionsRef.current
      const isLast = list[list.length - 1]?.id === id
      // Enter at the end of the last step goes on to the add box, which is the
      // next step. So does Enter in a full list.
      if (!after.trim() && (isLast || list.length >= MAX_INSTRUCTIONS)) {
        addBoxRef.current?.focus()
        return
      }
      if (list.length >= MAX_INSTRUCTIONS) return
      const added = newStep(after.trim())
      setSteps(prev =>
        prev.flatMap(row =>
          row.id === id ? [{ ...row, content: before.trim() }, added] : [row]
        )
      )
      setFocusStep({ id: added.id, at: 'start' })
    },
    [setSteps]
  )

  const pasteIntoStep = useCallback(
    (id: string, joined: string, pasted: string) => {
      const lines = splitLines(joined, { steps: true })
      const room = MAX_INSTRUCTIONS - instructionsRef.current.length
      // Only list markers: let the browser paste them as they are.
      if (!lines.length) return false
      // The step's own box would cut off what doesn't fit, so it all goes to the
      // add box instead, which keeps it.
      if (lines.length - 1 > room || lines.some(l => l.length > INSTRUCTION_MAX_LENGTH)) {
        setText([textRef.current.trim(), pasted.trim()].filter(Boolean).join('\n'))
        addBoxRef.current?.focus()
        toast("That's more than fits in this step, so it's in the box below.")
        return true
      }
      const [first, ...rest] = lines
      const added = rest.map(newStep)
      setSteps(prev =>
        prev.flatMap(row => (row.id === id ? [{ ...row, content: first }, ...added] : [row]))
      )
      if (added.length) setFocusStep({ id: added[added.length - 1].id, at: 'end' })
      return true
    },
    [setSteps, setText]
  )

  const dropEmptyStep = useCallback(
    (id: string, byKey: boolean) => {
      if (!byKey) {
        // Left by a click, maybe on a button below. Taking the row out right
        // away would move that button from under the pointer.
        setTimeout(() => {
          const row = listRef.current?.querySelector(`[data-row="${id}"]`)
          if (row?.contains(document.activeElement)) return
          setSteps(prev =>
            prev.filter(r => r.id !== id || !isStep(r) || r.content.trim() !== '')
          )
        }, 250)
        return
      }
      const list = instructionsRef.current
      const at = list.findIndex(row => row.id === id)
      setSteps(prev => prev.filter(row => row.id !== id))
      if (list[at - 1]) setFocusStep({ id: list[at - 1].id, at: 'end' })
      else addBoxRef.current?.focus()
    },
    [setSteps, listRef]
  )

  const removeRow = (row: InstructionsType) => {
    // Nothing to bring back from an empty one.
    if (!isStep(row) || row.content.trim()) noteRemoved(instructions, row.id, stepName(row))
    setSteps(prev => prev.filter(r => r.id !== row.id))
  }

  const undoLast = () => {
    takeBack()
    if (undo?.kind === 'removed') setFocusStep({ id: undo.row.id, at: 'end' })
    else addBoxRef.current?.focus()
  }

  const addSection = () => {
    if (addBoxRef.current?.add() !== 'kept') setNamingSection(true)
  }

  useImperativeHandle(handleRef, () => ({
    add: () => addBoxRef.current?.add() ?? 'empty',
    focus: () => addBoxRef.current?.focus(),
  }))

  const undoAfter =
    undo?.kind === 'removed' && undo.afterId !== null
      ? (instructions.find(row => row.id === undo.afterId) ?? instructions[instructions.length - 1])?.id
      : undefined
  const removedNotice = undo?.kind === 'removed' && (
    <li key='undo'>
      <UndoNotice text={undo.text} onUndo={undoLast} />
    </li>
  )

  return (
    <div data-list>
      <div className='cr-section-head'>
        <h2 id='section-instructions'>
          Instructions{invalid && <AlertCircleIcon aria-hidden='true' />}
        </h2>
        {instructions.length > 1 && (
          <button type='button' className='cr-sort' aria-pressed={sorting} onClick={() => setSorting(!sorting)}>
            {sorting ? 'Done' : 'Reorder'}
          </button>
        )}
      </div>
      <ol className={`cr-steps ${sorting ? 'sorting' : ''}`} ref={listRef} {...reorder.dropProps}>
        {undo?.kind === 'removed' && !undoAfter && removedNotice}
        {instructions.map((row, i) => (
          <React.Fragment key={row.id}>
            <li
              className={`cr-step-row ${isStep(row) ? '' : 'is-section'} ${draggingId === row.id ? 'dragging' : ''}`}
              {...rowProps(row.id)}
            >
              <DragHandle name={stepName(row)} {...handleProps(row.id)} />
              {isStep(row) ? (
                <StepRow
                  step={row}
                  onChange={changeStep}
                  onSplit={splitStep}
                  onPasteLines={pasteIntoStep}
                  onEmpty={dropEmptyStep}
                />
              ) : (
                <RowText
                  className='section'
                  text={row.label}
                  label='Edit section name'
                  maxLength={LABEL_MAX_LENGTH}
                  onSave={label =>
                    setInstructions(prev => prev.map(r => (r.id === row.id ? { ...r, label } : r)))
                  }
                >
                  {row.label}
                </RowText>
              )}
              {sorting && (
                <MoveButtons
                  name={stepName(row)}
                  isFirst={i === 0}
                  isLast={i === instructions.length - 1}
                  onMove={(by, control) => moveBy(row.id, by, control)}
                />
              )}
              <RemoveButton name={stepName(row)} onRemove={() => removeRow(row)} />
            </li>
            {undoAfter === row.id && removedNotice}
          </React.Fragment>
        ))}
      </ol>
      {namingSection && (
        <NewSection
          onAdd={label =>
            setSteps(prev =>
              prev.length < MAX_INSTRUCTIONS ? [...prev, { id: uuidv4(), label }] : prev
            )
          }
          onClose={byKey => {
            setNamingSection(false)
            if (byKey) addBoxRef.current?.focus()
          }}
        />
      )}
      <div className='cr-next-step'>
        <span className='cr-num next' aria-hidden='true'>
          {instructions.filter(isStep).length + 1}
        </span>
        <AddBox
          handleRef={addBoxRef}
          label='Add steps'
          placeholder='Type or paste steps'
          noun='step'
          text={text}
          setText={setText}
          room={MAX_INSTRUCTIONS - instructions.length}
          limit={MAX_INSTRUCTIONS}
          maxLength={INSTRUCTION_MAX_LENGTH}
          steps
          invalid={invalid}
          describedBy={describedBy}
          onAdd={addLines}
        />
      </div>
      <div className='cr-list-foot'>
        {instructions.length < MAX_INSTRUCTIONS && (
          <button type='button' className='cr-add-section' onClick={addSection}>
            <PlusIcon /> Add section
          </button>
        )}
        {undo?.kind === 'added' && <UndoNotice text={undo.text} onUndo={undoLast} />}
      </div>
      <p className='sr-only' role='status'>
        {reorder.moved}
      </p>
    </div>
  )
}

export default InstructionsContainer
