import React, { FC } from 'react'

type ChipsProps = {
  // The id of the heading or label that names the group.
  labelledBy: string
  options: { value: string; label: string }[]
  chosen: string[]
  setChosen: React.Dispatch<React.SetStateAction<string[]>>
  invalid?: boolean
  describedBy?: string
}

// Pick any number of options, all of them in view.
const Chips: FC<ChipsProps> = ({
  labelledBy,
  options,
  chosen,
  setChosen,
  invalid,
  describedBy,
}) => (
  <div className='cr-chips' role='group' aria-labelledby={labelledBy} aria-describedby={describedBy}>
    {options.map(({ value, label }, i) => (
      <button
        key={value}
        type='button'
        aria-pressed={chosen.includes(value)}
        // Where a refused publish puts the focus.
        aria-invalid={(invalid && i === 0) || undefined}
        onClick={() =>
          setChosen(prev =>
            prev.includes(value) ? prev.filter(v => v !== value) : [...prev, value]
          )
        }
      >
        {label}
      </button>
    ))}
  </div>
)

export default Chips
