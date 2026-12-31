import React, { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useScrollToTopOnFocus } from 'src/hooks/useScrollToTopOnFocus'

const scrollIntoView = vi.fn()
let viewport: EventTarget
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
const keyboardOpens = () => act(() => void viewport.dispatchEvent(new Event('resize')))

describe('useScrollToTopOnFocus', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    phone = true
    viewport = new EventTarget()
    scrollIntoView.mockClear()
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width') && phone,
    }))
    Element.prototype.scrollIntoView = scrollIntoView
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('scrolls on focus, and again when the keyboard has opened', () => {
    render(<Box />)
    focus()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    keyboardOpens()
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it('leaves the page alone once the keyboard has settled', () => {
    render(<Box />)
    focus()
    vi.advanceTimersByTime(1000)
    keyboardOpens()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it("doesn't pull back a visitor who tapped away", () => {
    render(<Box />)
    focus()
    act(() => screen.getByLabelText('box').blur())
    keyboardOpens()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('does nothing on a wide screen, or where it is off', () => {
    phone = false
    const { unmount } = render(<Box />)
    focus()
    unmount()
    phone = true
    render(<Box enabled={false} />)
    focus()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})
