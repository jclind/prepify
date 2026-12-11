import type { Location } from 'react-router-dom'

// Router state for a link or redirect to /login or /signup: where to go back to
// after signing in.
export type ReturnState = { from?: Pick<Location, 'pathname' | 'search' | 'hash'> }

const AUTH_PAGES = ['/login', '/signup', '/forgot-password', '/create-username']

// Where to go after signing in. Only a path on this site, and never one of the
// sign-in pages; anything else means home.
export const returnPath = (state: unknown): string => {
  const from = (state as ReturnState | null)?.from
  const pathname = from?.pathname
  if (
    typeof pathname !== 'string' ||
    !/^\/(?![/\\])/.test(pathname) ||
    AUTH_PAGES.includes(pathname)
  ) {
    return '/'
  }
  return `${pathname}${from?.search ?? ''}${from?.hash ?? ''}`
}
