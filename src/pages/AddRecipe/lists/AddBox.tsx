import React, { FC, Ref, useImperativeHandle, useRef, useState } from 'react'
import GrowingTextarea from 'src/pages/AddRecipe/lists/GrowingTextarea'
import { splitLines } from 'src/pages/AddRecipe/lists/splitLines'

export type AddBoxHandle = {
  // Moves whatever is typed into the list. 'kept' means some of it couldn't go
  // in and is still in the box, with the reason under it.
  add: () => 'empty' | 'added' | 'kept'
  focus: () => void
}

type AddBoxProps = {
  label: string
  placeholder: string
  // "ingredient" or "step", for the messages.
  noun: string
  text: string
  setText: (text: string) => void
  // How many more rows the list can take.
  room: number
  limit: number
  maxLength: number
  steps?: boolean
  invalid?: boolean
  describedBy?: string
  onAdd: (lines: string[]) => void
  handleRef?: Ref<AddBoxHandle>
}

// Where ingredients and steps are typed or pasted, at the end of their list. A
// pasted list becomes one row per line. Lines that don't fit stay in the box,
// so nothing pasted goes missing.
const AddBox: FC<AddBoxProps> = ({
  label,
  placeholder,
  noun,
  text,
  setText,
  room,
  limit,
  maxLength,
  steps = false,
  invalid,
  describedBy,
  onAdd,
  handleRef,
}) => {
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const [problem, setProblem] = useState('')
  const problemId = `${noun}-box-problem`

  const add = (from: string) => {
    const lines = splitLines(from, { steps })
    if (!lines.length) {
      setText('')
      setProblem('')
      return 'empty'
    }
    // Everything from the first line that doesn't fit stays behind, so the list
    // keeps the order it was pasted in.
    const stop = lines.findIndex((line, i) => line.length > maxLength || i >= room)
    const added = stop < 0 ? lines : lines.slice(0, stop)
    const kept = stop < 0 ? [] : lines.slice(stop)
    const isFull = kept.length > 0 && kept[0].length <= maxLength
    setText(kept.join('\n'))
    setProblem(
      isFull
        ? `A recipe can have ${limit} ${noun}s, counting section names. ${kept.length === 1 ? 'This one is' : 'These are'} left over.`
        : kept.length
          ? kept.length === 1
            ? `This is over ${maxLength} characters. Shorten it to add it.`
            : `The first line here is over ${maxLength} characters. Shorten it to add the rest.`
          : ''
    )
    if (added.length) onAdd(added)
    return kept.length ? 'kept' : 'added'
  }

  const focus = () => {
    boxRef.current?.focus({ preventScroll: true })
    boxRef.current?.scrollIntoView({ block: 'center' })
  }
  useImperativeHandle(handleRef, () => ({ add: () => add(text), focus }))

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text')
    if (!/[\r\n]/.test(pasted.trim())) return
    e.preventDefault()
    const { selectionStart, selectionEnd } = e.currentTarget
    add(text.slice(0, selectionStart) + pasted + text.slice(selectionEnd))
  }

  return (
    <div className='cr-add-wrap'>
      <div className={`cr-add ${invalid ? 'invalid' : ''}`}>
        <GrowingTextarea
          boxRef={boxRef}
          value={text}
          onValue={value => {
            setText(value)
            if (problem) setProblem('')
          }}
          onEnter={() => add(text)}
          onPaste={handlePaste}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={invalid || !!problem || undefined}
          aria-describedby={problem ? problemId : describedBy}
          enterKeyHint='enter'
        />
        <button
          type='button'
          onClick={() => {
            add(text)
            boxRef.current?.focus()
          }}
        >
          Add<span className='sr-only'> {noun}</span>
        </button>
      </div>
      <p className='cr-problem' id={problemId} role='status'>
        {problem}
      </p>
    </div>
  )
}

export default AddBox
