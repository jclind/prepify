import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const sdk = vi.hoisted(() => ({ init: vi.fn(), captureException: vi.fn(), setUser: vi.fn() }))
vi.mock('src/util/sentryClient', () => sdk)

const loadSentry = async (dsn: string) => {
  vi.resetModules()
  vi.stubEnv('VITE_SENTRY_DSN', dsn)
  return import('src/util/sentry')
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

describe('sentry, loaded late', () => {
  it('reports what happened before the SDK arrived, after starting it', async () => {
    const sentry = await loadSentry('https://key@sentry.test/1')
    const boom = new Error('boom')
    sentry.setSentryUser({ uid: 'u1' })
    sentry.captureException(boom, { tags: { kind: 'network' } })
    expect(sdk.captureException).not.toHaveBeenCalled()

    await waitFor(() =>
      expect(sdk.captureException).toHaveBeenCalledWith(boom, { tags: { kind: 'network' } })
    )
    expect(sdk.setUser).toHaveBeenCalledWith({ id: 'u1' })
    expect(sdk.init.mock.invocationCallOrder[0]).toBeLessThan(
      sdk.setUser.mock.invocationCallOrder[0]
    )
    expect(sdk.init).toHaveBeenCalledTimes(1)
  })

  it('catches an uncaught error during startup, once', async () => {
    const sentry = await loadSentry('https://key@sentry.test/1')
    sentry.initSentry()
    const early = new Error('early')
    window.dispatchEvent(new ErrorEvent('error', { error: early }))
    await waitFor(() => expect(sdk.captureException).toHaveBeenCalledTimes(1))
    expect(sdk.captureException.mock.calls[0][0]).toBe(early)

    // From here the SDK's own listeners report these.
    // (With no listener left, Vitest would report it as its own uncaught error.)
    const sdkListener = vi.fn()
    window.addEventListener('error', sdkListener, { once: true })
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('late') }))
    expect(sdkListener).toHaveBeenCalled()
    expect(sdk.captureException).toHaveBeenCalledTimes(1)
  })

  it('does nothing without a DSN', async () => {
    const sentry = await loadSentry('')
    sentry.initSentry()
    sentry.captureException(new Error('boom'))
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(sdk.init).not.toHaveBeenCalled()
  })
})

describe('ErrorBoundary', () => {
  it('shows the fallback, reports the crash, and recovers on reset', async () => {
    const { ErrorBoundary } = await loadSentry('https://key@sentry.test/1')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const crash = new Error('render')
    let broken = true
    const Page = () => {
      if (broken) throw crash
      return <p>page</p>
    }
    render(
      <ErrorBoundary
        fallback={({ error, resetError }) => (
          <button onClick={resetError}>{(error as Error).message}</button>
        )}
      >
        <Page />
      </ErrorBoundary>
    )
    await waitFor(() =>
      expect(sdk.captureException).toHaveBeenCalledWith(crash, expect.anything())
    )
    broken = false
    fireEvent.click(screen.getByText('render'))
    expect(screen.getByText('page')).toBeInTheDocument()
  })
})
