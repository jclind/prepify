// Remembers the id a draft was published with until the server's answer arrives,
// so a try after a lost answer, even one after a reload, names the same recipe.
// Cleared once a publish is confirmed: the draft can outlive it (a failed delete,
// a second tab), and publishing that must not touch the recipe it already made.

const KEY_PREFIX = 'prepify.unconfirmedPublish.'

// localStorage can throw (blocked site data, a full quota). Then the id lasts
// until a reload.
const memory = new Map<string, string>()

export const unconfirmedPublish = {
  get(draftId: string): string | null {
    try {
      return localStorage.getItem(KEY_PREFIX + draftId) ?? memory.get(draftId) ?? null
    } catch {
      return memory.get(draftId) ?? null
    }
  },
  set(draftId: string, submitId: string): void {
    try {
      localStorage.setItem(KEY_PREFIX + draftId, submitId)
    } catch {
      memory.set(draftId, submitId)
    }
  },
  clear(draftId: string): void {
    memory.delete(draftId)
    try {
      localStorage.removeItem(KEY_PREFIX + draftId)
    } catch {
      // Nothing was stored.
    }
  },
}
