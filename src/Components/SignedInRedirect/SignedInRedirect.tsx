import React, { FC, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import AuthAPI from 'src/api/auth'
import RouteFallback from 'src/Components/RouteFallback/RouteFallback'
import { returnPath } from 'src/util/returnPath'

// Past this, go on without an answer. AuthContext checks again on the next page.
export const USERNAME_WAIT_MS = 3000

// Where the login and signup pages send a user who has signed in: to pick a
// username if they have none, or back to where they came from. Checking first
// means a new user doesn't see that page flash by on the way to the username.
const SignedInRedirect: FC = () => {
  const { state } = useLocation()
  const [hasUsername, setHasUsername] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false
    const settle = (value: boolean) => {
      if (!cancelled) setHasUsername(value)
    }
    const timer = setTimeout(() => settle(true), USERNAME_WAIT_MS)
    AuthAPI.getUsername().then(
      username => settle(!!username),
      () => settle(true)
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  if (hasUsername === null) return <RouteFallback />
  return hasUsername ? (
    <Navigate to={returnPath(state)} replace />
  ) : (
    <Navigate to='/create-username' replace state={state} />
  )
}

export default SignedInRedirect
