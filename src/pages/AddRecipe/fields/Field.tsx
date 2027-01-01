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

// A label over its control. A field that's only missing turns red with an icon,
// and the list by Publish names it, so its message is left to screen readers.
// Any other problem says what's wrong under the box.
const Field: FC<FieldProps> = ({ label, htmlFor, optional, error, note, children }) => (
  <div className={`cr-field ${error ? 'invalid' : ''}`}>
    <div className='cr-label'>
      <label htmlFor={htmlFor}>
        {error && <AlertCircleIcon aria-hidden='true' />}
        {label}
        {optional && <span className='optional'> (optional)</span>}
      </label>
      {note && <span className='note'>{note}</span>}
    </div>
    {children}
    {error && (
      <p
        id={errorId(htmlFor)}
        className={/(is|are) required$/.test(error) ? 'sr-only' : 'cr-problem'}
      >
        {error}
      </p>
    )}
  </div>
)

export default Field
