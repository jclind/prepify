import { createElement, useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import GamificationAPI from 'src/api/gamification'
import { AwardIcon } from 'src/Components/icons'
import { useAccountStatus } from 'src/hooks/useAccountStatus'
import { Gamification } from 'types'

// useAchievementsToast — celebrate any achievements earned since the user last
// looked, then mark them acknowledged so the toast won't fire again on the next
// load. Several can unlock at once (e.g. a new user's first visit), so collapse
// those into one summary toast rather than stacking a wall of them.
export function useAchievementsToast(
  uid: string | null | undefined,
  gamification: Gamification | null | undefined
): void {
  const queryClient = useQueryClient()
  const status = useAccountStatus(uid)?.status
  // Already announced here. Two quick actions can both be answered before the
  // first acknowledgement lands, and the second answer lists the first unlock
  // again.
  const announced = useRef(new Set<string>())

  useEffect(() => {
    if (!gamification || gamification.newlyUnlocked.length === 0) return
    // The server refuses the acknowledgement from a suspended or banned account,
    // so the toast would fire on every visit. It waits until the account is
    // active again.
    if (status !== 'active') return
    const byId = new Map(gamification.achievements.map(a => [a.id, a]))
    const names = gamification.newlyUnlocked
      .filter(id => !announced.current.has(`${uid}:${id}`))
      .map(id => byId.get(id)?.name)
      .filter((n): n is string => !!n)
    gamification.newlyUnlocked.forEach(id => announced.current.add(`${uid}:${id}`))
    const icon = createElement(AwardIcon)
    if (names.length === 1) {
      toast.success(`Achievement unlocked: ${names[0]}!`, { icon })
    } else if (names.length > 1) {
      toast.success(`${names.length} achievements unlocked!`, { icon })
    }
    GamificationAPI.acknowledgeAchievements(gamification.newlyUnlocked)
      .then(() =>
        queryClient.invalidateQueries({ queryKey: ['gamification', uid] })
      )
      .catch(() => {
        // Non-fatal: if the ack fails, the toast simply re-fires next load.
      })
  }, [gamification, status, uid, queryClient])
}
