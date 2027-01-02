import React, { FC, useEffect, useRef, useState } from 'react'
import { LABEL_MAX_LENGTH } from 'src/util/recipeLimits'

type NewSectionProps = {
  onAdd: (name: string) => void
  // `byKey` says Enter or Escape closed it, so focus needs somewhere to go.
  onClose: (byKey: boolean) => void
}

// The box for a new section's name. It isn't in the recipe until it has one.
const NewSection: FC<NewSectionProps> = ({ onAdd, onClose }) => {
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const doneRef = useRef(false)
  useEffect(() => inputRef.current?.focus(), [])

  const finish = (add: boolean, byKey: boolean) => {
    if (doneRef.current) return
    doneRef.current = true
    if (add && name.trim()) onAdd(name.trim())
    onClose(byKey)
  }

  return (
    <input
      ref={inputRef}
      className='cr-new-section'
      aria-label='Section name'
      placeholder='For the sauce'
      maxLength={LABEL_MAX_LENGTH}
      autoComplete='off'
      value={name}
      onChange={e => setName(e.target.value)}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return
        e.preventDefault()
        finish(e.key === 'Enter', true)
      }}
      onBlur={() => finish(true, false)}
    />
  )
}

export default NewSection
