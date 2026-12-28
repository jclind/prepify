import React, { FC, useId } from 'react'

type TailSpinProps = {
  height?: number | string
  width?: number | string
  color?: string
  ariaLabel?: string
}

const turn = (
  <animateTransform
    attributeName='transform'
    type='rotate'
    from='0 18 18'
    to='360 18 18'
    dur='0.9s'
    repeatCount='indefinite'
  />
)

// The house spinner (docs/design/loading-states.md). It's the drawing from
// react-loader-spinner, which brought in styled-components, stylis, and
// tinycolor2, about 20 kB gzipped on every page, to wrap this SVG.
export const TailSpin: FC<TailSpinProps> = ({
  height = 80,
  width = 80,
  color = 'currentColor',
  ariaLabel = 'loading',
}) => {
  const fade = useId()
  return (
    <div style={{ display: 'flex' }} role='progressbar' aria-busy='true' aria-label={ariaLabel}>
      <svg width={width} height={height} viewBox='0 0 38 38' aria-hidden='true'>
        <defs>
          <linearGradient id={fade} x1='8.042%' y1='0%' x2='65.682%' y2='23.865%'>
            <stop stopColor={color} stopOpacity='0' offset='0%' />
            <stop stopColor={color} stopOpacity='.631' offset='63.146%' />
            <stop stopColor={color} offset='100%' />
          </linearGradient>
        </defs>
        <g fill='none' fillRule='evenodd' transform='translate(1 1)'>
          <path d='M36 18c0-9.94-8.06-18-18-18' stroke={color} strokeWidth='2'>
            {turn}
          </path>
          <circle fill='#fff' cx='36' cy='18' r='1'>
            {turn}
          </circle>
        </g>
      </svg>
    </div>
  )
}
