// Shared send window for admin alert emails, kept in Mongo so every server
// process agrees on it (a per-process timestamp lets each instance send its own
// copy). One doc per alert name in `alertThrottle`, keyed by `_id`, so it needs
// no index and never grows past a handful of docs.
//
// `pending` counts events since the last send. Each event bumps it, then tries
// a conditional update that only matches when the last send is older than the
// window. Mongo applies that update to at most one racing request, so exactly
// one of them wins the send.

// Record one event for `name` and try to claim this window's send. Returns the
// number of events since the last send (this one included) when the caller won
// and should send, or null when a send already went out inside the window.
// Throws on a DB error; the caller picks fail-open or fail-closed.
async function claimAlertSend(db, name, windowMs, now = new Date()) {
  const col = db.collection('alertThrottle')
  await col.updateOne({ _id: name }, { $inc: { pending: 1 } }, { upsert: true })
  const cutoff = new Date(now.getTime() - windowMs)
  const before = await col.findOneAndUpdate(
    // `$not: { $gt }` also matches a doc that has never sent (no lastSentAt).
    { _id: name, lastSentAt: { $not: { $gt: cutoff } } },
    { $set: { lastSentAt: now, pending: 0 } },
    { returnDocument: 'before' }
  )
  return before ? before.pending : null
}

module.exports = { claimAlertSend }
