import React, { FC, TextareaHTMLAttributes, useRef } from 'react'
import { useAutoGrow } from 'src/pages/AddRecipe/lists/useAutoGrow'

type GrowingTextareaProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange'
> & {
  value: string
  onValue: (value: string) => void
  onEnter?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  boxRef?: React.RefObject<HTMLTextAreaElement | null>
}

// A text box that starts one line tall and grows with its text. Enter calls
// `onEnter` when it's given; Shift+Enter still makes a new line.
const GrowingTextarea: FC<GrowingTextareaProps> = ({
  value,
  onValue,
  onEnter,
  onKeyDown,
  boxRef,
  ...rest
}) => {
  const ownRef = useRef<HTMLTextAreaElement>(null)
  const ref = boxRef ?? ownRef
  useAutoGrow(ref, value)
  return (
    <textarea
      rows={1}
      dir='auto'
      {...rest}
      ref={ref}
      value={value}
      onChange={e => onValue(e.target.value)}
      onKeyDown={e => {
        onKeyDown?.(e)
        // Enter also confirms a word in a Japanese or Chinese keyboard.
        if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || !onEnter) return
        e.preventDefault()
        if (!e.repeat) onEnter(e)
      }}
    />
  )
}

export default GrowingTextarea
