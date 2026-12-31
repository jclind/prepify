import { useCallback, useEffect, useRef } from 'react'
import { MOBILE_QUERY } from 'src/Components/Navbar/menu/useIsMobile'

// Space left above the element, in px.
const GAP = 12
// How long the keyboard gets to open, in ms.
const SETTLE = 1000

/**
 * On a phone, brings an element to the top of the screen when its text box is
 * tapped, so the suggestions under it sit above the keyboard. Returns the box's
 * focus handler.
 *
 * iPhone Safari also moves the page as the keyboard opens, by shifting the
 * visible part of the screen (`visualViewport.offsetTop`). So the first move is
 * instant, which leaves Safari nothing to do, and any shift it still makes is
 * taken back out. Without that the box can end up under the clock.
 */
export const useScrollToTopOnFocus = (
  ref: React.RefObject<HTMLElement | null>,
  enabled: boolean
): (() => void) => {
  const stopRef = useRef<() => void>(undefined)
  useEffect(() => () => stopRef.current?.(), [])

  return useCallback(() => {
    if (!enabled || !window.matchMedia?.(MOBILE_QUERY).matches) return
    stopRef.current?.()

    const viewport = window.visualViewport
    const place = () => {
      // The keyboard closing is a resize too. Don't pull back someone who left.
      if (!ref.current?.contains(document.activeElement)) return
      const top =
        ref.current.getBoundingClientRect().top - (viewport?.offsetTop ?? 0) - GAP
      // <body> is what scrolls here, not the window (index.scss).
      if (Math.abs(top) > 1) document.body.scrollTop += top
    }

    const stop = () => {
      window.clearTimeout(timer)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
      window.removeEventListener('touchmove', stop)
      window.removeEventListener('wheel', stop)
    }
    const timer = window.setTimeout(() => {
      place()
      stop()
    }, SETTLE)
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    // Once the visitor scrolls the page, it's theirs.
    window.addEventListener('touchmove', stop, { passive: true })
    window.addEventListener('wheel', stop, { passive: true })
    stopRef.current = stop
    place()
  }, [ref, enabled])
}
