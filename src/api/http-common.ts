import axios from 'axios'
import { getAuth } from 'firebase/auth'
import toast from 'react-hot-toast'
import { API_BASE_URL, resolveApiBaseUrl } from 'src/api/baseUrl'
import { captureException, sentryEnabled } from 'src/util/sentry'
import { wasSignedIn } from 'src/util/signedInHint'

declare module 'axios' {
  interface AxiosRequestConfig {
    // A read that answers the same for everyone. It goes out with no token, so it
    // doesn't wait for Firebase to restore the session.
    publicRead?: boolean
  }
}

export { API_BASE_URL, resolveApiBaseUrl }

export const http = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-type': 'application/json',
  },
})

// The most recent Firebase ID token, cached synchronously as a side effect of
// the request interceptor below. `getIdToken()` is async and won't reliably
// resolve during page unload, so the draft-autosave keepalive flush
// (src/api/drafts.ts) reads this cached value synchronously to authenticate its
// fetch. Firebase tokens live ~1h, so a token cached from any recent request is
// still valid for the flush.
let cachedIdToken: string | null = null

// The last token the interceptor attached, or null if no authenticated request
// has gone out yet this session. Used only by the unload keepalive flush.
export function getCachedIdToken(): string | null {
  return cachedIdToken
}

// Proactively populate the token cache so the unload flush has a token even if
// no authenticated request has happened yet (e.g. the user types and closes the
// tab within the autosave debounce window). Best-effort and non-throwing.
export async function warmIdToken(): Promise<void> {
  try {
    const user = getAuth().currentUser
    if (user) cachedIdToken = await user.getIdToken()
  } catch {
    // getAuth() throws when no Firebase app is initialized (e.g. in tests);
    // warming is best-effort, so swallow it.
  }
}

http.interceptors.request.use(async config => {
  if (config.publicRead) return config
  const auth = getAuth()
  // A page can ask before Firebase has restored the session. Where a user is
  // likely, wait, or an admin or author would get the visitor's answer.
  if (!auth.currentUser && wasSignedIn()) await auth.authStateReady?.()
  const user = auth.currentUser
  if (user) {
    const token = await user.getIdToken()
    cachedIdToken = token
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

// A request that got no response at all: offline, the server down, or a
// network whose DNS or firewall blocks the site (some block *.railway.app,
// which is why the API is served from the site's own domain). Without a
// message the page just renders empty and looks broken. The fixed toast id
// keeps a page's worth of failed calls to one notice.
export const API_UNREACHABLE_TOAST_ID = 'api-unreachable'
export const API_UNREACHABLE_MESSAGE =
  'Could not reach Prepify. Check your connection, or try a different network.'
export const OFFLINE_MESSAGE =
  'You appear to be offline. Check your connection and try again.'
const UNREACHABLE_TOAST_MS = 8000

// Something the user asked for that didn't reach the server. It takes the shared
// notice's place, so there's one alert and it says what failed. It holds that
// place, so a background request failing around the same time (draft autosave, a
// refetch) can't replace it. Any answer from the server ends the hold.
let unreachableToastUntil = 0
export function toastUnreachable(message: string): void {
  unreachableToastUntil = Date.now() + UNREACHABLE_TOAST_MS
  toast.error(message, {
    id: API_UNREACHABLE_TOAST_ID,
    duration: UNREACHABLE_TOAST_MS,
  })
}

// Only a request axios actually sent counts. The response interceptor also
// receives failures from the request interceptor (say, a sign-in token that
// can't refresh), which never reached the network, so blaming the visitor's
// connection for those would be wrong.
export function isUnreachableError(error: unknown): boolean {
  return axios.isAxiosError(error) && !error.response && error.code !== 'ERR_CANCELED'
}

const isAccountBlocked = (error: unknown): boolean =>
  axios.isAxiosError(error) &&
  ['ACCOUNT_SUSPENDED', 'ACCOUNT_BANNED'].includes(error.response?.data?.code)

// For the catch of something the user asked for. When the server couldn't be
// reached, the interceptor below has just shown the shared notice, and a second
// toast beside it would be one problem told twice.
export function toastSaveError(error: unknown, message: string): void {
  // The interceptor below has said the account is suspended, which is the reason.
  if (isAccountBlocked(error)) return
  if (!isUnreachableError(error)) toast.error(message)
  else {
    const what = message.replace(/ Please try again\.$/, '')
    toastUnreachable(`${what} Check your connection and try again.`)
  }
}

// Surface a clear message when a suspended/banned account is blocked from a
// write (server requireActive returns 403 with a machine code). Without this,
// every gated action would just fail with a generic error. The rejection still
// propagates so callers can handle it too.
http.interceptors.response.use(
  response => {
    unreachableToastUntil = 0
    return response
  },
  error => {
    const data = error.response?.data
    if (error.response) unreachableToastUntil = 0
    if (isAccountBlocked(error)) {
      const base =
        data.code === 'ACCOUNT_BANNED'
          ? 'Your account has been banned.'
          : 'Your account is suspended.'
      // One id, since publishing makes two calls that are both refused.
      toast.error(data.reason ? `${base} ${data.reason}` : base, { id: 'account-blocked' })
    }
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    if (isUnreachableError(error) && Date.now() >= unreachableToastUntil) {
      toast.error(offline ? OFFLINE_MESSAGE : API_UNREACHABLE_MESSAGE, {
        id: API_UNREACHABLE_TOAST_ID,
        duration: UNREACHABLE_TOAST_MS,
      })
    }
    // Report server faults (5xx) and network failures (no response) to Sentry
    // so silent backend breakage is visible without relying on a user report.
    // `kind: network` is what the "visitors can't reach the API" monitor counts,
    // so only those two go under it. A failure before the request was sent (the
    // request interceptor, like a token refresh) is reported as `request-setup`.
    // Cancelled requests and client-side 4xx are expected and stay out. The
    // rejection still propagates to callers unchanged.
    if (sentryEnabled) {
      const status = error.response?.status
      const unreachable = isUnreachableError(error)
      // A 5xx with code UPSTREAM_FAILED is a service the API calls failing
      // (the ingredient lookup), reported by the server too. The API answered, so it's not an
      // outage.
      const upstream =
        status !== undefined && status >= 500 && data?.code === 'UPSTREAM_FAILED'
      const kind = upstream
        ? 'upstream'
        : unreachable || (status !== undefined && status >= 500)
          ? 'network'
          : !axios.isAxiosError(error)
            ? 'request-setup'
            : null
      if (kind) {
        const method = error.config?.method?.toUpperCase() ?? 'REQUEST'
        const url = error.config?.url ?? 'unknown'
        captureException(error, {
          tags: { kind, http_status: status ?? 'no-response' },
          extra: { method, url },
        })
      }
    }
    return Promise.reject(error)
  }
)
