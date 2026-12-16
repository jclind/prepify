import { QueryClient, queryOptions } from '@tanstack/react-query'
import GamificationAPI from 'src/api/gamification'

export const gamificationQuery = (uid: string | null | undefined) =>
  queryOptions({
    queryKey: ['gamification', uid],
    queryFn: () => GamificationAPI.getGamification(),
  })

/**
 * Ask the server for the user's achievements after something that can earn one:
 * a save, a written review, or a published recipe. AchievementsToast announces
 * anything new. Best-effort, so it never rejects and callers don't await it.
 */
export const checkAchievements = async (
  queryClient: QueryClient,
  uid: string | null | undefined
): Promise<void> => {
  if (!uid) return
  const query = gamificationQuery(uid)
  try {
    // A fetch that started before the action would answer without it, and
    // fetchQuery would join that one instead of starting its own.
    await queryClient.cancelQueries({ queryKey: query.queryKey })
    await queryClient.fetchQuery({ ...query, staleTime: 0 })
  } catch {
    // The Account page checks again whenever it opens.
  }
}
