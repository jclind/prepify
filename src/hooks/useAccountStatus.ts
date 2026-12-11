import { useQuery } from '@tanstack/react-query'
import AuthAPI from 'src/api/auth'

// The signed-in user's own standing: active, suspended, or banned. Undefined
// until it loads.
export const useAccountStatus = (uid: string | null | undefined) =>
  useQuery({
    queryKey: ['my-status', uid],
    queryFn: () => AuthAPI.getAccountStatus(),
    enabled: !!uid,
    staleTime: 60_000,
  }).data
