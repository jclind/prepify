import React, { FC, ReactNode } from 'react'
import { AlertCircleIcon } from 'src/Components/icons'

type FieldProps = {
  label: string
  // The id of the control, which the label names.
  htmlFor: string
  optional?: boolean
  error?: string
  // Shown at the right of the label, like "45/50".
  note?: string
  children: ReactNode
}

// The id of a field's error message, for the control's aria-describedby.
export const errorId = (id: string) => `${id}-error`

// What's wrong with a field, under it. One that's only missing already turned red,
// and a line here would push the page down, so that's left to screen readers.
export const Problem: FC<{ id: string; error?: string }> = ({ id, error }) =>
  error ? (
    <p id={errorId(id)} className={/(is|are) required$/.test(error) ? 'sr-only' : 'cr-problem'}>
      {error}
    </p>
  ) : null

const Field: FC<FieldProps> = ({ label, htmlFor, optional, error, note, children }) => (
  <div className={`cr-field ${error ? 'invalid' : ''}`}>
    <div className='cr-label'>
      <label htmlFor={htmlFor}>
        {label}
        {optional && <span className='optional'> (optional)</span>}
        {error && <AlertCircleIcon aria-hidden='true' />}
      </label>
      {note && <span className='note'>{note}</span>}
    </div>
    {children}
    <Problem id={htmlFor} error={error} />
  </div>
)

export default Field
