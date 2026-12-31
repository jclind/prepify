import React, { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useScrollToTopOnFocus } from 'src/hooks/useScrollToTopOnFocus'

// Where the box sits on the page, before any scrolling.
const PAGE_TOP = 250
let viewport: EventTarget & { offsetTop: number }
let phone: boolean

const Box = ({ enabled = true }: { enabled?: boolean }) => {
  const ref = useRef<HTMLDivElement>(null)
  const onFocus = useScrollToTopOnFocus(ref, enabled)
  return (
    <div ref={ref}>
      <input aria-label='box' onFocus={onFocus} />
    </div>
  )
}

const focus = () => act(() => screen.getByLabelText('box').focus())
const blur = () => act(() => screen.getByLabelText('box').blur())
// Safari shifts what's visible by `px` as the keyboard opens.
const shiftScreen = (px: number, event = 'scroll') => {
  viewport.offsetTop = px
  act(() => void viewport.dispatchEvent(new Event(event)))
}
const fromVisibleTop = () => PAGE_TOP - document.body.scrollTop - viewport.offsetTop

describe('useScrollToTopOnFocus', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    phone = true
    viewport = Object.assign(new EventTarget(), { offsetTop: 0 })
    document.body.scrollTop = 0
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('matchMedia', () => ({ matches: phone }))
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top: PAGE_TOP - document.body.scrollTop }) as DOMRect
    )
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.scrollTop = 0
  })

  it('puts the box 12px from the top as soon as it is tapped', () => {
    render(<Box />)
    focus()
    expect(fromVisibleTop()).toBe(12)
  })

  it.each(['scroll', 'resize'])('takes out the shift Safari adds (%s)', event => {
    render(<Box />)
    focus()
    shiftScreen(62, event)
    expect(fromVisibleTop()).toBe(12)
  })

  it('checks once more at the end, in case no event came', () => {
    render(<Box />)
    focus()
    viewport.offsetTop = 62
    vi.advanceTimersByTime(1000)
    expect(fromVisibleTop()).toBe(12)
  })

  it('leaves the page alone once the keyboard has settled', () => {
    render(<Box />)
    focus()
    vi.advanceTimersByTime(1000)
    document.body.scrollTop = 40
    shiftScreen(0, 'resize')
    expect(document.body.scrollTop).toBe(40)
  })

  it.each(['touchmove', 'wheel'])("doesn't pull back a visitor who scrolls (%s)", event => {
    render(<Box />)
    focus()
    window.dispatchEvent(new Event(event))
    document.body.scrollTop = 40
    shiftScreen(0, 'resize')
    vi.advanceTimersByTime(1000)
    expect(document.body.scrollTop).toBe(40)
  })

  it("doesn't pull back a visitor who tapped away", () => {
    render(<Box />)
    focus()
    blur()
    document.body.scrollTop = 40
    shiftScreen(0, 'resize')
    vi.advanceTimersByTime(1000)
    expect(document.body.scrollTop).toBe(40)
  })

  it('does nothing on a wide screen, or where it is off', () => {
    phone = false
    const { unmount } = render(<Box />)
    focus()
    unmount()
    phone = true
    render(<Box enabled={false} />)
    focus()
    expect(document.body.scrollTop).toBe(0)
  })
})
