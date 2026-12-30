import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import { shareLink } from 'src/util/shareLink'

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const LINK = { title: 'Chili · Prepify', url: 'https://prepifymeals.com/recipes/1' }
const writeText = vi.fn()
const withShare = (share?: () => Promise<void>) =>
  vi.stubGlobal('navigator', { clipboard: { writeText }, ...(share && { share }) })

describe('shareLink', () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear()
    vi.mocked(toast.error).mockClear()
    writeText.mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('opens the share sheet and copies nothing', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    withShare(share)
    await shareLink(LINK, 'Copied.')
    expect(share).toHaveBeenCalledWith(LINK)
    expect(writeText).not.toHaveBeenCalled()
  })

  it.each([
    ['the sheet is closed without sharing', 'AbortError'],
    ['a second tap finds the sheet open', 'InvalidStateError'],
  ])('does nothing when %s', async (_name, error) => {
    withShare(() => Promise.reject(new DOMException('', error)))
    await shareLink(LINK, 'Copied.')
    expect(writeText).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it.each([
    ['there is no share sheet', undefined],
    ['the sheet fails', () => Promise.reject(new DOMException('no', 'NotAllowedError'))],
  ])('copies the link when %s', async (_name, share) => {
    withShare(share)
    await shareLink(LINK, 'Copied.')
    expect(writeText).toHaveBeenCalledWith(LINK.url)
    expect(toast.success).toHaveBeenCalledWith('Copied.')
  })

  it('says so when the link cannot be copied', async () => {
    writeText.mockRejectedValue(new Error('blocked'))
    withShare()
    await shareLink(LINK, 'Copied.')
    expect(toast.error).toHaveBeenCalledWith('Could not copy link.')
  })
})
