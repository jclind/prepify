import React, { FC, ReactNode, useEffect, useRef, useState } from 'react'
import GrowingTextarea from 'src/pages/AddRecipe/lists/GrowingTextarea'

type RowTextProps = {
  // What the editor opens with.
  text: string
  label: string
  maxLength: number
  onSave: (text: string) => void
  // What the row shows while it isn't being edited.
  children: ReactNode
  className?: string
}

// A row's text, which turns into a box when it's clicked. Enter or leaving it
// saves. Escape, or clearing it, keeps the row as it was. The editor is only on
// the page while it's open, so Tab can't land in a hidden one.
const RowText: FC<RowTextProps> = ({
  text,
  label,
  maxLength,
  onSave,
  children,
  className = '',
}) => {
  const [draft, setDraft] = useState<string | null>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const refocusRef = useRef(false)
  const isOpen = draft !== null

  useEffect(() => {
    if (isOpen) {
      const box = boxRef.current
      box?.focus()
      box?.setSelectionRange(box.value.length, box.value.length)
    } else if (refocusRef.current) {
      buttonRef.current?.focus({ preventScroll: true })
    }
    refocusRef.current = false
  }, [isOpen])

  const close = (save: boolean, byKey: boolean) => {
    if (draft === null) return
    const typed = draft.replace(/\s+/g, ' ').trim()
    refocusRef.current = byKey
    setDraft(null)
    if (save && typed && typed !== text) onSave(typed)
  }

  return isOpen ? (
    <GrowingTextarea
      className={`cr-row-edit ${className}`}
      boxRef={boxRef}
      value={draft}
      onValue={setDraft}
      maxLength={maxLength}
      aria-label={label}
      enterKeyHint='done'
      onEnter={() => close(true, true)}
      onKeyDown={e => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        close(false, true)
      }}
      onBlur={() => close(true, false)}
    />
  ) : (
    <button
      type='button'
      ref={buttonRef}
      dir='auto'
      className={`cr-row-text ${className}`}
      onClick={() => setDraft(text)}
    >
      {children}
    </button>
  )
}

export default RowText
