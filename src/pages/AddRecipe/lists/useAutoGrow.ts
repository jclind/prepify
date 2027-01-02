import { RefObject, useLayoutEffect } from 'react'

// Browsers with `field-sizing: content` grow the box in CSS alone.
const growsInCss =
  typeof CSS !== 'undefined' && !!CSS.supports?.('field-sizing', 'content')

// Makes a textarea as tall as its text, for the browsers that need help.
export const useAutoGrow = (
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string
) => {
  useLayoutEffect(() => {
    const box = ref.current
    if (growsInCss || !box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`
  }, [ref, value])
}
