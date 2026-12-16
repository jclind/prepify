import { FC } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from 'src/context/AuthContext'
import { useAchievementsToast } from 'src/hooks/useAchievementsToast'
import { gamificationQuery } from 'src/util/gamificationQuery'

// Mounted once, beside the Toaster, so an unlock is announced on whatever page
// it happens. It never fetches by itself (enabled: false): it watches the shared
// cache, which checkAchievements fills after an action that can earn one, and
// the Account page fills when it opens.
const AchievementsToast: FC = () => {
  const uid = useAuth()?.user?.uid
  const { data } = useQuery({ ...gamificationQuery(uid), enabled: false })
  useAchievementsToast(uid, data)
  return null
}

export default AchievementsToast
