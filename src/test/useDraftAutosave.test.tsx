import { vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import {
  hasDraftableContent,
  useDraftAutosave,
} from 'src/pages/AddRecipe/useDraftAutosave'
import DraftAPI from 'src/api/drafts'
import { RecipeDraftContent, RecipeDraftType } from 'types'

vi.mock('src/api/drafts', () => ({
  default: {
    createDraft: vi.fn(),
    updateDraft: vi.fn(),
    deleteDraft: vi.fn(),
    warmAuth: vi.fn(),
    // Return true by default so the unload flush marks itself as having fired
    // (mirrors a real flush that found a cached token).
    flushDraftKeepalive: vi.fn(() => true),
  },
  DRAFT_LIMIT_CODE: 'DRAFT_LIMIT',
  DRAFT_CONFLICT_CODE: 'DRAFT_CONFLICT',
}))

const mockedDraftAPI = DraftAPI as unknown as {
  createDraft: ReturnType<typeof vi.fn>
  updateDraft: ReturnType<typeof vi.fn>
  deleteDraft: ReturnType<typeof vi.fn>
  warmAuth: ReturnType<typeof vi.fn>
  flushDraftKeepalive: ReturnType<typeof vi.fn>
}

// A promise whose resolution we control, to model an in-flight network request.
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => {
    resolve = r
  })
  return { promise, resolve }
}

const createdDraft: RecipeDraftType = {
  _id: 'new-draft',
  userId: 'test-uid',
  title: 'Soup',
  createdAt: '1000',
  updatedAt: '1000',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

// Work entered before the title was once never saved (bug-hunt D3).
describe('hasDraftableContent', () => {
  it.each<RecipeDraftContent>([
    { title: 'Soup' },
    { description: 'Cozy winter soup' },
    { servings: 4 },
    { prepTime: 15 },
    { cookTime: 30 },
    { fridgeLife: 3 },
    { freezerLife: 30 },
    { ingredients: [{ label: 'Broth', id: 'l1' }] },
    { instructions: [{ content: 'Simmer', index: 1, id: 's1' }] },
    { cuisine: 'Italian' },
    { mealTypes: ['dinner'] },
    { nutritionLabels: ['Vegan'] },
  ])('%o alone is enough to start a draft', content => {
    expect(hasDraftableContent(content)).toBe(true)
  })

  it('an untouched form is not', () => {
    expect(
      hasDraftableContent({ title: ' ', servings: null, fridgeLife: 0, ingredients: [] })
    ).toBe(false)
  })
})

describe('useDraftAutosave — publish during in-flight create (finding #2)', () => {
  it('deletes the draft that finishes creating after publish, instead of orphaning it', async () => {
    const created = deferred<RecipeDraftType>()
    mockedDraftAPI.createDraft.mockReturnValue(created.promise)
    const onDraftCreated = vi.fn()

    const { result, rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: null,
          draftUpdatedAt: null,
          onDraftCreated,
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )

    // First enable establishes the baseline; an edit then schedules the save.
    rerender({ content: { title: 'Soup' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    // createDraft is now in flight (its promise hasn't resolved).
    expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1)

    // User publishes: clearDraft disables autosave. No id exists yet to delete.
    await act(async () => {
      await result.current.clearDraft()
    })

    // The create now resolves — the hook must delete the just-created draft
    // rather than adopt it (which would leave an orphan after publish). Flush
    // the saveNow continuation that runs after createDraft's promise settles.
    await act(async () => {
      created.resolve(createdDraft)
      await created.promise
      await Promise.resolve()
    })

    expect(mockedDraftAPI.deleteDraft).toHaveBeenCalledWith('new-draft')
    expect(onDraftCreated).not.toHaveBeenCalled()
  })
})

describe('useDraftAutosave — leaving the page', () => {
  const leaveAfter = async (
    title: string | null,
    { wait = 0, draftId = null as string | null } = {}
  ) => {
    const onSavedOnLeave = vi.fn()
    const { result, rerender, unmount } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId,
          draftUpdatedAt: draftId && '1000',
          onDraftCreated: vi.fn(),
          onSavedOnLeave,
        }),
      { initialProps: { content: { title: 'Old' } as RecipeDraftContent } }
    )
    if (title) rerender({ content: { title } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(wait)
    })
    return { onSavedOnLeave, result, unmount }
  }
  const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))

  it('reports a draft that autosave already stored', async () => {
    mockedDraftAPI.createDraft.mockResolvedValue(createdDraft)
    const { onSavedOnLeave, unmount } = await leaveAfter('Soup', { wait: 1500 })
    expect(onSavedOnLeave).not.toHaveBeenCalled()
    unmount()
    await settle()
    expect(onSavedOnLeave).toHaveBeenCalledTimes(1)
  })

  it('waits for the last edits to be stored before reporting', async () => {
    const created = deferred<RecipeDraftType>()
    mockedDraftAPI.createDraft.mockReturnValue(created.promise)
    const { onSavedOnLeave, unmount } = await leaveAfter('Soup')
    unmount()
    await settle()
    expect(onSavedOnLeave).not.toHaveBeenCalled()
    created.resolve(createdDraft)
    await settle()
    expect(onSavedOnLeave).toHaveBeenCalledTimes(1)
  })

  it('says nothing when the save fails', async () => {
    mockedDraftAPI.createDraft.mockRejectedValue(new Error('offline'))
    const { onSavedOnLeave, unmount } = await leaveAfter('Soup')
    unmount()
    await settle()
    expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1)
    expect(onSavedOnLeave).not.toHaveBeenCalled()
  })

  it('says nothing about a draft that was opened and left alone', async () => {
    const { onSavedOnLeave, unmount } = await leaveAfter(null, { draftId: 'd1' })
    unmount()
    await settle()
    expect(onSavedOnLeave).not.toHaveBeenCalled()
  })

  it('says nothing after publishing', async () => {
    mockedDraftAPI.createDraft.mockResolvedValue(createdDraft)
    const { onSavedOnLeave, result, unmount } = await leaveAfter('Soup', { wait: 1500 })
    await act(() => result.current.clearDraft())
    unmount()
    await settle()
    expect(onSavedOnLeave).not.toHaveBeenCalled()
  })
})

describe('useDraftAutosave — draft cap (finding #4)', () => {
  it('notifies once and stops retrying creation when the server reports the cap', async () => {
    mockedDraftAPI.createDraft.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: { code: 'DRAFT_LIMIT', error: 'Too many drafts — delete some.' },
      },
    })
    const onLimitReached = vi.fn()

    const { rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: null,
          draftUpdatedAt: null,
          onDraftCreated: vi.fn(),
          onLimitReached,
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )

    rerender({ content: { title: 'Soup' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })

    expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1)
    expect(onLimitReached).toHaveBeenCalledWith('Too many drafts — delete some.')

    // A further edit must NOT fire another create attempt (no per-keystroke
    // request storm against a known-full account).
    rerender({ content: { title: 'Soup updated' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1)
    expect(onLimitReached).toHaveBeenCalledTimes(1)
  })
})

describe('useDraftAutosave — updatedAt concurrency guard (B5)', () => {
  it("sends the known base updatedAt and bumps it from each response, so the next save's precondition is current", async () => {
    mockedDraftAPI.updateDraft
      .mockResolvedValueOnce({ ...createdDraft, updatedAt: '2000' })
      .mockResolvedValueOnce({ ...createdDraft, updatedAt: '3000' })

    const { rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: 'existing-draft',
          draftUpdatedAt: '1000',
          onDraftCreated: vi.fn(),
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )

    rerender({ content: { title: 'Soup' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    expect(mockedDraftAPI.updateDraft).toHaveBeenNthCalledWith(
      1,
      'existing-draft',
      { title: 'Soup' },
      '1000'
    )

    rerender({ content: { title: 'Soup, again' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    // The precondition is the '2000' the first save's response returned, not
    // the '1000' the hook was originally handed — proves the bump, not a
    // resend of the stale prop.
    expect(mockedDraftAPI.updateDraft).toHaveBeenNthCalledWith(
      2,
      'existing-draft',
      { title: 'Soup, again' },
      '2000'
    )
  })

  it('adopts the updatedAt that arrives AFTER mount (page opened with ?draftId), so the first autosave does not 409', async () => {
    // Regression (found in V8 live verification): when AddRecipe mounts with
    // ?draftId already in the URL — the normal resume flow from the drafts
    // list, or refreshing a resumed draft — `draftId` never changes after
    // mount. The hydrated `updatedAt` arrives via the prop alone, later. The
    // pre-fix hook synced updatedAtRef only on draftId changes, so it stayed
    // null and every autosave sent an empty precondition → guaranteed
    // DRAFT_CONFLICT 409 → autosave dead for the session.
    mockedDraftAPI.updateDraft.mockResolvedValue({
      ...createdDraft,
      updatedAt: '2000',
    })

    const { rerender } = renderHook(
      ({ content, enabled, draftUpdatedAt }) =>
        useDraftAutosave({
          content,
          enabled,
          isSignedIn: true,
          canCreate: true,
          draftId: 'existing-draft', // fixed from the first render, like a URL param
          draftUpdatedAt,
          onDraftCreated: vi.fn(),
        }),
      {
        initialProps: {
          // While hydration is loading: autosave disabled, no version yet.
          content: { title: '' } as Record<string, unknown>,
          enabled: false,
          draftUpdatedAt: null as string | null,
        },
      }
    )

    // Hydration completes: content + version land, autosave enables. draftId
    // itself never changes.
    rerender({
      content: { title: 'Resumed Soup' },
      enabled: true,
      draftUpdatedAt: '1000',
    })
    // User edits.
    rerender({
      content: { title: 'Resumed Soup, tweaked' },
      enabled: true,
      draftUpdatedAt: '1000',
    })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })

    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledWith(
      'existing-draft',
      { title: 'Resumed Soup, tweaked' },
      '1000' // pre-fix this was '' (the null the hook saw at mount)
    )
  })

  it('surfaces a conflict and stops autosaving once the server 409s a stale base version', async () => {
    mockedDraftAPI.updateDraft.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          code: 'DRAFT_CONFLICT',
          error: 'This draft was updated elsewhere.',
        },
      },
    })
    const onConflict = vi.fn()

    const { result, rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: 'existing-draft',
          draftUpdatedAt: '1000',
          onDraftCreated: vi.fn(),
          onConflict,
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )

    rerender({ content: { title: 'Soup' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1)
    expect(onConflict).toHaveBeenCalledWith('This draft was updated elsewhere.')
    expect(result.current.status).toBe('conflict')

    // Further edits must NOT retry against the same (now-known-stale) draft —
    // no repeated 409s, and no silent clobber attempt.
    rerender({ content: { title: 'Soup, one more edit' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1)
    expect(onConflict).toHaveBeenCalledTimes(1)
  })
})

describe('useDraftAutosave — open draft deleted elsewhere (W14 404 recovery)', () => {
  it('drops the dead id, notifies once, and re-creates a new draft on the next edit', async () => {
    // The draft this tab is autosaving into was deleted elsewhere (another tab's
    // Drafts list, or the POST 25-cap trim evicting the oldest). The server
    // answers the autosave PUT with a bare 404 (no DRAFT_CONFLICT code). Pre-fix
    // the hook fell into the generic `else`, set 'error' with draftId still set,
    // and every keystroke retried the doomed PUT forever — the editor wedged.
    mockedDraftAPI.updateDraft.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { error: 'Draft not found' } },
    })
    mockedDraftAPI.createDraft.mockResolvedValue({
      ...createdDraft,
      _id: 'recreated-draft',
      updatedAt: '5000',
    })
    const onDeletedElsewhere = vi.fn()
    const onDraftCreated = vi.fn()

    const { result, rerender } = renderHook(
      ({ content, draftId, draftUpdatedAt }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId,
          draftUpdatedAt,
          onDraftCreated,
          onDeletedElsewhere,
        }),
      {
        initialProps: {
          content: { title: '' } as Record<string, unknown>,
          draftId: 'existing-draft' as string | null,
          draftUpdatedAt: '1000' as string | null,
        },
      }
    )

    // Edit → the autosave PUT fires and 404s.
    rerender({
      content: { title: 'Soup' },
      draftId: 'existing-draft',
      draftUpdatedAt: '1000',
    })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1)
    // Notified exactly once, calm 'idle' badge (never the stuck 'error'), and
    // NO immediate re-create — that's deferred to the next edit by design.
    expect(onDeletedElsewhere).toHaveBeenCalledTimes(1)
    expect(onDeletedElsewhere).toHaveBeenCalledWith(
      'This draft was deleted elsewhere — your edits here will be saved as a new draft.'
    )
    expect(result.current.status).toBe('idle')
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()

    // The caller reacts to onDeletedElsewhere by nulling the draftId it owns
    // (useRecipeForm does exactly this). The next edit must now POST a brand-new
    // draft — not retry the dead PUT — and adopt the freshly created id/version.
    rerender({
      content: { title: 'Soup revived' },
      draftId: null,
      draftUpdatedAt: null,
    })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1)
    expect(mockedDraftAPI.createDraft).toHaveBeenCalledWith({
      title: 'Soup revived',
    })
    // The dead draft is never PUT to again after the 404.
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1)
    expect(onDraftCreated).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'recreated-draft', updatedAt: '5000' })
    )
    expect(result.current.status).toBe('saved')
  })

  it('does not resurrect the dead draft via the unload flush after a 404', async () => {
    mockedDraftAPI.updateDraft.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { error: 'Draft not found' } },
    })

    const { rerender } = renderHook(
      ({ content, draftId, draftUpdatedAt }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId,
          draftUpdatedAt,
          onDraftCreated: vi.fn(),
          onDeletedElsewhere: vi.fn(),
        }),
      {
        initialProps: {
          content: { title: '' } as Record<string, unknown>,
          draftId: 'existing-draft' as string | null,
          draftUpdatedAt: '1000' as string | null,
        },
      }
    )

    rerender({
      content: { title: 'Soup' },
      draftId: 'existing-draft',
      draftUpdatedAt: '1000',
    })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })

    // Caller nulls the id in response to the 404; the user then edits and a hard
    // unload fires before the debounce. The flush must POST a NEW draft (id null),
    // never PUT the dead 'existing-draft' with a stale precondition.
    rerender({
      content: { title: 'Soup revived' },
      draftId: null,
      draftUpdatedAt: null,
    })
    act(() => {
      window.dispatchEvent(new Event('beforeunload'))
    })
    expect(mockedDraftAPI.flushDraftKeepalive).toHaveBeenCalledWith(
      null,
      { title: 'Soup revived' },
      '',
      expect.objectContaining({ supersede: false })
    )
  })
})

describe('useDraftAutosave — unload flush (V8 item 1)', () => {
  // jsdom dispatches beforeunload/pagehide as ordinary events, so we can assert
  // the handler fires the keepalive save with the right payload. What jsdom
  // CANNOT model — and must be verified live — is that fetch({keepalive:true})
  // actually completes after the document is torn down, and that a real Firebase
  // token was cached; here DraftAPI.flushDraftKeepalive is mocked.
  const renderCreate = () =>
    renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: null,
          draftUpdatedAt: null,
          onDraftCreated: vi.fn(),
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )

  it('flushes an unsaved new draft on beforeunload, before the debounce fires', () => {
    const { rerender } = renderCreate()
    // Edit, but do NOT advance to the 1500ms autosave — the change is still
    // sitting in the debounce window, exactly the work a hard refresh would lose.
    rerender({ content: { title: 'Soup' } })
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()

    act(() => {
      window.dispatchEvent(new Event('beforeunload'))
    })
    expect(mockedDraftAPI.flushDraftKeepalive).toHaveBeenCalledTimes(1)
    expect(mockedDraftAPI.flushDraftKeepalive).toHaveBeenCalledWith(
      null,
      { title: 'Soup' },
      '',
      expect.objectContaining({ supersede: false })
    )
  })

  it('carries the current B5 updatedAt precondition when flushing an existing draft', () => {
    const { rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: 'existing-draft',
          draftUpdatedAt: '1000',
          onDraftCreated: vi.fn(),
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )
    rerender({ content: { title: 'Soup' } })

    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    // The flush must send the same `updatedAt` the normal PUT path sends, or the
    // server's concurrency precondition would 409 every flushed save. Nothing of
    // this tab's is in flight, so a newer draft is another tab's and must win.
    expect(mockedDraftAPI.flushDraftKeepalive).toHaveBeenCalledWith(
      'existing-draft',
      { title: 'Soup' },
      '1000',
      expect.objectContaining({ supersede: false })
    )
  })

  it("supersedes only its own autosave, when one hasn't been answered yet", async () => {
    mockedDraftAPI.updateDraft.mockReturnValue(new Promise(() => {}))
    const { rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: 'existing-draft',
          draftUpdatedAt: '1000',
          onDraftCreated: vi.fn(),
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )
    rerender({ content: { title: 'Soup' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    rerender({ content: { title: 'Soup, hot' } })

    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(mockedDraftAPI.flushDraftKeepalive).toHaveBeenCalledWith(
      'existing-draft',
      { title: 'Soup, hot' },
      '1000',
      expect.objectContaining({ supersede: true })
    )
  })

  it('builds on the flushed version when the page comes back from the browser cache', () => {
    const { rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: true,
          canCreate: true,
          draftId: 'existing-draft',
          draftUpdatedAt: '1000',
          onDraftCreated: vi.fn(),
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )
    rerender({ content: { title: 'Soup' } })
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    mockedDraftAPI.flushDraftKeepalive.mock.calls[0][3].onSaved('2000')
    act(() => {
      window.dispatchEvent(new Event('pageshow'))
    })

    rerender({ content: { title: 'Soup, hot' } })
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(mockedDraftAPI.flushDraftKeepalive.mock.calls[1].slice(0, 3)).toEqual([
      'existing-draft',
      { title: 'Soup, hot' },
      '2000',
    ])
  })

  it('does not flush twice when both beforeunload and pagehide fire', () => {
    const { rerender } = renderCreate()
    rerender({ content: { title: 'Soup' } })

    act(() => {
      window.dispatchEvent(new Event('beforeunload'))
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(mockedDraftAPI.flushDraftKeepalive).toHaveBeenCalledTimes(1)
  })
})

describe('useDraftAutosave — signed-out (V8 item 2)', () => {
  it('shows calm sign-in guidance and attempts no save when signed out', async () => {
    const { result, rerender } = renderHook(
      ({ content }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn: false,
          canCreate: true,
          draftId: null,
          draftUpdatedAt: null,
          onDraftCreated: vi.fn(),
        }),
      { initialProps: { content: { title: '' } as Record<string, unknown> } }
    )

    rerender({ content: { title: 'Soup' } })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })

    // Calm 'signed-out' status (never 'error'), and no doomed save attempt.
    expect(result.current.status).toBe('signed-out')
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
    expect(mockedDraftAPI.updateDraft).not.toHaveBeenCalled()
    expect(mockedDraftAPI.warmAuth).not.toHaveBeenCalled()
  })
})

describe('useDraftAutosave — passive sign-out badge (W15 bug 4a)', () => {
  it('flips to signed-out immediately on a passive sign-out, without a further edit', async () => {
    // Regression: the unchanged-content early-return sat BEFORE the isSignedIn
    // check in the debounced effect. On a *passive* sign-out (token expiry, or
    // signing out in another tab) the content hasn't changed, so the effect
    // returned early and the badge kept showing 'saved' until the next
    // keystroke. The signed-out guidance must correct immediately.
    mockedDraftAPI.updateDraft.mockResolvedValue({
      ...createdDraft,
      updatedAt: '2000',
    })

    const { result, rerender } = renderHook(
      ({ content, isSignedIn }) =>
        useDraftAutosave({
          content,
          enabled: true,
          isSignedIn,
          canCreate: true,
          draftId: 'existing-draft',
          draftUpdatedAt: '1000',
          onDraftCreated: vi.fn(),
        }),
      {
        initialProps: {
          content: { title: 'Soup' } as Record<string, unknown>,
          isSignedIn: true,
        },
      }
    )

    // An edit saves, so lastSaved === current content (the no-op-return trap).
    rerender({ content: { title: 'Soup, saved' }, isSignedIn: true })
    await act(async () => {
      vi.advanceTimersByTime(1500)
      await Promise.resolve()
    })
    expect(result.current.status).toBe('saved')

    // The user signs out elsewhere; no new keystroke, content is byte-identical.
    // Pre-fix the badge stayed 'saved'; post-fix it corrects to 'signed-out'.
    rerender({ content: { title: 'Soup, saved' }, isSignedIn: false })
    expect(result.current.status).toBe('signed-out')
  })
})
