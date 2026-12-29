import toast from 'react-hot-toast'
import { PROFILE_LINK_COPY_ERROR } from 'src/util/toastMessages'

/**
 * Opens the device's share sheet, or copies the link and says `copied` where
 * there isn't one. Closing the sheet without sharing does nothing.
 */
export async function shareLink(
  link: { title: string; url: string },
  copied: string
): Promise<void> {
  if (navigator.share) {
    try {
      await navigator.share(link)
      return
    } catch (err) {
      if ((err as Error | null)?.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(link.url)
    toast.success(copied)
  } catch {
    toast.error(PROFILE_LINK_COPY_ERROR)
  }
}
