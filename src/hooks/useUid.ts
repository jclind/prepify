import AuthAPI from 'src/api/auth'
import { useAuth } from 'src/context/AuthContext'

// The signed-in user's uid, or null. Use this while rendering: pages show before
// Firebase has restored the session, and AuthAPI.getUID() alone wouldn't
// re-render the component once it has.
export const useUid = (): string | null => {
  useAuth()
  return AuthAPI.getUID()
}
