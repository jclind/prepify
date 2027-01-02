import React, { FC } from 'react'
import { InstructionsType } from 'types'
import { INSTRUCTION_MAX_LENGTH } from 'src/util/recipeLimits'
import GrowingTextarea from 'src/pages/AddRecipe/lists/GrowingTextarea'

type StepRowProps = {
  step: Extract<InstructionsType, { content: string }>
  onChange: (id: string, content: string) => void
  // Enter: the text before and after the cursor.
  onSplit: (id: string, before: string, after: string) => void
  // A pasted list: the step's text with it in, and the list alone. False leaves
  // the paste to the browser.
  onPasteLines: (id: string, joined: string, pasted: string) => boolean
  // An empty step goes away when it's left, or on Backspace.
  onEmpty: (id: string, byKey: boolean) => void
}

// A step is always a text box, so it's edited by typing in it.
const StepRow: FC<StepRowProps> = ({ step, onChange, onSplit, onPasteLines, onEmpty }) => (
  <>
    <span className='cr-num' aria-hidden='true'>
      {step.index}
    </span>
    <GrowingTextarea
      className='cr-step'
      value={step.content}
      onValue={content => onChange(step.id, content)}
      maxLength={INSTRUCTION_MAX_LENGTH}
      aria-label={`Step ${step.index}`}
      enterKeyHint='enter'
      onEnter={e => {
        const { value, selectionStart, selectionEnd } = e.currentTarget
        if (value.trim()) {
          onSplit(step.id, value.slice(0, selectionStart), value.slice(selectionEnd))
        }
      }}
      onPaste={e => {
        const { value, selectionStart, selectionEnd } = e.currentTarget
        const pasted = e.clipboardData.getData('text')
        if (!/[\r\n]/.test(pasted.trim())) return
        const joined = value.slice(0, selectionStart) + pasted + value.slice(selectionEnd)
        if (onPasteLines(step.id, joined, pasted)) e.preventDefault()
      }}
      onKeyDown={e => {
        if (e.key !== 'Backspace' || step.content) return
        e.preventDefault()
        onEmpty(step.id, true)
      }}
      onBlur={() => {
        if (!step.content.trim()) onEmpty(step.id, false)
      }}
    />
  </>
)

export default React.memo(StepRow)
