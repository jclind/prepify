import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { version } from 'src/Components/Footer/footerData'

// ---------------------------------------------------------------------------
// Sentry (client error monitoring). Entirely env-gated on VITE_SENTRY_DSN: with
// no DSN set — local dev, CI, anyone who hasn't configured it — every export
// here no-ops, so the app behaves exactly as before.
//
// The SDK is about 30 kB gzipped and nothing on screen needs it, so it loads once
// the page has, or at the first error, whichever comes first. Everything before
// that waits in a queue: initSentry() listens for uncaught errors from the start,
// so an error during startup is still reported.
// ---------------------------------------------------------------------------

type SentryClient = typeof import('src/util/sentryClient')
type CaptureHint = Parameters<SentryClient['captureException']>[1]

const dsn = import.meta.env.VITE_SENTRY_DSN

/** True only when a DSN is configured. */
export const sentryEnabled = Boolean(dsn)

let client: SentryClient | undefined
let loading: Promise<void> | undefined
const queue: Array<(sentry: SentryClient) => void> = []

const onError = (event: ErrorEvent) =>
  captureException(event.error ?? event.message, {
    mechanism: { handled: false, type: 'onerror' },
  })
const onRejection = (event: PromiseRejectionEvent) =>
  captureException(event.reason, {
    mechanism: { handled: false, type: 'onunhandledrejection' },
  })

const load = (): Promise<void> =>
  (loading ??= import('src/util/sentryClient').then(
    sentry => {
      // Sentry's own listeners take over from here.
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
      sentry.init({
        dsn,
        environment: import.meta.env.MODE,
        release: version,
        // Light tracing — enough to spot slow transactions without flooding the
        // free-tier quota. Bump if/when we actually use performance data.
        tracesSampleRate: 0.1,
      })
      client = sentry
      queue.splice(0).forEach(send => send(sentry))
    },
    () => {
      // Offline, or a deploy replaced the file. Keep the queue: the next error
      // tries again.
      loading = undefined
    }
  ))

const send = (call: (sentry: SentryClient) => void) => {
  if (client) call(client)
  else queue.push(call)
}

/** Runs `task` when the page has loaded and the browser has a moment. */
const whenIdle = (task: () => void) => {
  const idle = () =>
    'requestIdleCallback' in window
      ? window.requestIdleCallback(task, { timeout: 3000 })
      : setTimeout(task, 1000)
  if (document.readyState === 'complete') idle()
  else window.addEventListener('load', idle, { once: true })
}

export function initSentry(): void {
  if (!sentryEnabled) return
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  whenIdle(() => void load())
}

export function captureException(error: unknown, hint?: CaptureHint): void {
  if (!sentryEnabled) return
  send(sentry => sentry.captureException(error, hint))
  if (!client) void load()
}

/**
 * Attach the signed-in user to error reports so a crash is traceable to an
 * account. Called from AuthContext on auth state changes; clears on logout.
 * No-ops when Sentry is disabled.
 */
export function setSentryUser(user: { uid: string } | null): void {
  if (!sentryEnabled) return
  send(sentry => sentry.setUser(user ? { id: user.uid } : null))
}

type ErrorBoundaryProps = {
  children: ReactNode
  fallback: (props: { error: unknown; resetError: () => void }) => ReactNode
}

/** Shows `fallback` in place of a tree that crashed, and reports the crash. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { crash: { error: unknown } | null }
> {
  state = { crash: null as { error: unknown } | null }

  static getDerivedStateFromError(error: unknown) {
    return { crash: { error } }
  }

  componentDidCatch(error: unknown, { componentStack }: ErrorInfo) {
    captureException(error, {
      captureContext: { contexts: { react: { componentStack } } },
      mechanism: { handled: true, type: 'react.errorboundary' },
    })
  }

  resetError = () => this.setState({ crash: null })

  render() {
    const { crash } = this.state
    if (!crash) return this.props.children
    return this.props.fallback({ error: crash.error, resetError: this.resetError })
  }
}
