import { minToHrMin } from 'src/util/minToHrMin'

/** Minutes as people read them: 45 is "45 min", 65 is "1h 5m", 120 is "2h". */
export const formatDuration = (totalMin: number): string => {
  const { hours, minutes } = minToHrMin(totalMin) ?? { hours: 0, minutes: 0 }
  if (!hours) return `${minutes} min`
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`
}
