import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { useDelayedLoading } from 'src/hooks/useDelayedLoading'

// useDelayedLoading gates skeleton placeholders behind a delay: a query that
// resolves fast never flashes a skeleton, a genuinely slow one still gets one,
// and the skeleton disappears the moment loading ends.
function Harness({ loading, delayMs }: { loading: boolean; delayMs?: number }) {
  const show = useDelayedLoading(loading, delayMs)
  return <span data-testid='out'>{String(show)}</span>
}

// advance() runs the fake clock and lets React flush whatever the timer fired.
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

describe('useDelayedLoading', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('stays false while not loading, even after a long time', () => {
    vi.useFakeTimers()
    render(<Harness loading={false} />)
    advance(5000)
    expect(screen.getByTestId('out').textContent).toBe('false')
  })

  it('stays false for a load that finishes within the delay (no skeleton flash)', () => {
    vi.useFakeTimers()
    const { rerender } = render(<Harness loading={true} />)
    // A fast query resolves before the 220ms default delay.
    advance(219)
    rerender(<Harness loading={false} />)
    advance(1000)
    expect(screen.getByTestId('out').textContent).toBe('false')
  })

  it('turns true once loading has persisted past the delay', () => {
    vi.useFakeTimers()
    render(<Harness loading={true} />)
    advance(219)
    expect(screen.getByTestId('out').textContent).toBe('false')
    advance(1)
    expect(screen.getByTestId('out').textContent).toBe('true')
  })

  it('resets to false the moment loading ends, without waiting out the delay', () => {
    vi.useFakeTimers()
    const { rerender } = render(<Harness loading={true} />)
    advance(300)
    expect(screen.getByTestId('out').textContent).toBe('true')
    rerender(<Harness loading={false} />)
    expect(screen.getByTestId('out').textContent).toBe('false')
  })

  it('honours a custom delay', () => {
    vi.useFakeTimers()
    render(<Harness loading={true} delayMs={100} />)
    advance(99)
    expect(screen.getByTestId('out').textContent).toBe('false')
    advance(1)
    expect(screen.getByTestId('out').textContent).toBe('true')
  })
})

// The loading shell in index.html outlines the first page, so a delay there would
// be a blank gap between the outline and the same skeleton.
describe('useDelayedLoading behind the loading shell', () => {
  const freshHarness = async () => {
    vi.resetModules()
    const { useDelayedLoading: fresh } = await import('src/hooks/useDelayedLoading')
    return ({ loading }: { loading: boolean }) => <i>{String(fresh(loading))}</i>
  }
  const withShell = () => {
    const shell = document.createElement('div')
    shell.id = 'shell'
    document.body.append(shell)
    return () => shell.remove()
  }

  it('shows the first page at once, and only the first', async () => {
    const removeShell = withShell()
    const Fresh = await freshHarness()
    const first = render(<><Fresh loading /><Fresh loading /><Fresh loading={false} /></>)
    expect(first.container.textContent).toBe('truetruefalse')
    const later = render(<Fresh loading />)
    expect(later.container.textContent).toBe('false')
    removeShell()
  })

  it('keeps the delay where there is no shell', async () => {
    const Fresh = await freshHarness()
    expect(render(<Fresh loading />).container.textContent).toBe('false')
  })
})
