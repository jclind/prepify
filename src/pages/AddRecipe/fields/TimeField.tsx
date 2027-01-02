import React, { FC, useState } from 'react'
import { formatDuration } from 'src/util/formatDuration'
import { hrMinToMin } from 'src/util/hrMinToMin'
import { parseMinutes } from 'src/util/parseMinutes'
import Field, { errorId } from 'src/pages/AddRecipe/fields/Field'
import { TimeVal, UNREADABLE_TIME } from 'src/pages/AddRecipe/recipeFormValidation'

type TimeFieldProps = {
  label: 'Prep' | 'Cook'
  optional?: boolean
  value: TimeVal
  setValue: (value: TimeVal) => void
  // Told when text that isn't a time was left in the box, and when it's fixed.
  setUnreadable: (isUnreadable: boolean) => void
  error?: string
}

const toTime = (minutes: number): TimeVal => ({
  hours: Math.floor(minutes / 60),
  minutes: minutes % 60,
})

// One box for a time. It takes minutes, or a time as people write it ("1h 30m",
// "1:30"), and shows an hour or more as hours once it's left.
const TimeField: FC<TimeFieldProps> = ({
  label,
  optional,
  value,
  setValue,
  setUnreadable,
  error,
}) => {
  // What's being typed. Null while the box isn't in use.
  const [draft, setDraft] = useState<string | null>(null)
  // Text that was left in the box and isn't a time.
  const [unread, setUnread] = useState<string | null>(null)
  const minutes = value ? hrMinToMin(value) : null
  const isLong = minutes !== null && minutes >= 60
  const resting = unread ?? (minutes === null ? '' : isLong ? formatDuration(minutes) : String(minutes))

  const id = `recipe-${label.toLowerCase()}`
  const problem = unread !== null ? UNREADABLE_TIME : error
  return (
    <Field label={label} htmlFor={id} optional={optional} error={problem}>
      <span className='cr-unit'>
        <input
          id={id}
          className='cr-box'
          type='text'
          inputMode='numeric'
          autoComplete='off'
          required={!optional}
          value={draft ?? resting}
          // The same text it was showing, or the browser would drop its selection
          // and the next key would add to the old time.
          onFocus={() => setDraft(resting)}
          onChange={e => {
            const text = e.target.value
            const typed = parseMinutes(text)
            setDraft(text)
            setUnread(null)
            setUnreadable(false)
            setValue(typed === null ? null : toTime(typed))
          }}
          onBlur={() => {
            const text = draft?.trim() ?? ''
            const isUnreadable = !!text && parseMinutes(text) === null
            setUnread(isUnreadable ? text : null)
            setUnreadable(isUnreadable)
            setDraft(null)
          }}
          aria-label={`${label} time in minutes`}
          aria-invalid={!!problem || undefined}
          aria-describedby={problem ? errorId(id) : undefined}
        />
        {/* A longer number needs the room on a phone. */}
        {(draft !== null ? /^\d{0,3}$/.test(draft) : unread === null && !isLong) && (
          <span className='unit' aria-hidden='true'>
            min
          </span>
        )}
      </span>
    </Field>
  )
}

export default TimeField
