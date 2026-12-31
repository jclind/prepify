import { useCallback, useEffect, useRef } from 'react'
import { MOBILE_QUERY } from 'src/Components/Navbar/menu/useIsMobile'

/**
 * On a phone, brings an element to the top of the screen when its text box is
 * tapped, so the suggestions under it sit above the keyboard. Returns the box's
 * focus handler.
 *
 * iPhone Safari does its own scroll as the keyboard opens, so the position is
 * set again once the keyboard has resized the visible area. Space above the
 * element comes from its scroll-margin-top.
 */
export const useScrollToTopOnFocus = (
  ref: React.RefObject<HTMLElement | null>,
  enabled: boolean
): (() => void) => {
  const stopRef = useRef<() => void>(undefined)
  useEffect(() => () => stopRef.current?.(), [])

  return useCallback(() => {
    if (!enabled || !window.matchMedia?.(MOBILE_QUERY).matches) return

    // Not window.scrollTo: <body> is what scrolls here (index.scss).
    const scroll = () => {
      // The keyboard closing is a resize too. Don't pull back someone who left.
      if (!ref.current?.contains(document.activeElement)) return
      ref.current.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
        block: 'start',
      })
    }

    stopRef.current?.()
    const viewport = window.visualViewport
    const stop = () => {
      viewport?.removeEventListener('resize', scroll)
      window.clearTimeout(timer)
    }
    // Only while the keyboard is opening. After that the visitor is in charge.
    const timer = window.setTimeout(stop, 1000)
    viewport?.addEventListener('resize', scroll)
    stopRef.current = stop
    scroll()
  }, [ref, enabled])
}
