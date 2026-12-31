'use strict'
const policy = require('./player-settings.cjs')
const key = 'plugin.poi-plugin-request-verifier.sortieMaskingV1'
const intentKey = 'plugin.poi-plugin-request-verifier.sortieMaskingIntentV1'
// A pending intent precedes the payload. A confirmed intent binds the exact
// verified payload, so a restart cannot trust a mismatched or late write alone.
const transactions = new WeakMap()
// A host getter can synchronously unload and reload the plugin before a
// transaction even exists. Each retirement invalidates all prior readers.
const lifetimes = new WeakMap()
function beginRead(config) {
  const lifetime = lifetimes.get(config)
  return () => lifetime === lifetimes.get(config) && !transactions.has(config)
}
function validate(value) {
  return policy.validate({ ...policy.defaults(), leveling: value })?.leveling ?? null
}
function decode(raw) {
  try {
    return typeof raw === 'string' && raw.length < 100000 ? validate(JSON.parse(raw)) : null
  } catch {
    return null
  }
}
function marker(raw, phase) {
  return JSON.stringify({ phase, raw })
}
function intent(config) {
  const saved = config.get(intentKey, undefined)
  if (saved === undefined) return undefined
  try {
    if (typeof saved !== 'string' || saved.length > 210000) return null
    const value = JSON.parse(saved)
    if (
      !['pending', 'confirmed'].includes(value?.phase) ||
      saved !== marker(value.raw, value.phase)
    )
      return null
    const decoded = decode(value.raw)
    return decoded ? { ...value, decoded } : null
  } catch {
    return null
  }
}
function read(config) {
  const current = beginRead(config)
  if (!current()) return null
  try {
    const saved = intent(config)
    if (!current() || saved?.phase !== 'confirmed') return null
    const raw = config.get(key, undefined)
    return current() && raw === saved.raw ? saved.decoded : null
  } catch {
    return null
  }
}
function transaction(raw) {
  return { raw, busy: false }
}
function steps(tx) {
  return [
    [intentKey, marker(tx.raw, 'pending')],
    [key, tx.raw],
    [intentKey, marker(tx.raw, 'confirmed')],
  ]
}
function confirmed(config, tx) {
  return (
    transactions.get(config) === tx &&
    config.get(key, undefined) === tx.raw &&
    transactions.get(config) === tx &&
    config.get(intentKey, undefined) === marker(tx.raw, 'confirmed') &&
    transactions.get(config) === tx
  )
}
function migrate(config, member) {
  const current = beginRead(config)
  if (!current()) return
  try {
    const saved = intent(config)
    if (!current()) return
    if (saved === null) return // Never overwrite an unreadable marker.
    if (saved) {
      if (saved.phase !== 'confirmed' || config.get(key, undefined) !== saved.raw) {
        // A restart cannot establish the missing confirmation. Preserve the
        // durable choices but require a fresh explicit On after recovery.
        const value = validate({ ...saved.decoded, enabled: false })
        if (value && current()) transactions.set(config, transaction(JSON.stringify(value)))
      }
      return
    }
    const existing = config.get(key, undefined)
    if (!current()) return
    const prior = existing === undefined ? policy.read(config, member)?.leveling : decode(existing)
    if (!current() || !prior) return // Preserve malformed existing settings instead of replacing them.
    // With no durable intent, a first migration and a wholly lost earlier
    // migration are indistinguishable. Preserve choices, but never infer On
    // from the RV switch or an unmarked record. The owner may explicitly arm.
    const value = validate({ ...prior, enabled: false })
    if (!value) return
    const tx = transaction(JSON.stringify(value))
    tx.busy = true
    transactions.set(config, tx)
    try {
      for (const [name, raw] of steps(tx)) {
        config.set(name, raw)
        if (transactions.get(config) !== tx) return
        if (config.get(name, undefined) !== raw || transactions.get(config) !== tx) return
      }
      if (confirmed(config, tx)) transactions.delete(config)
    } finally {
      tx.busy = false
    }
  } catch {}
}
function canRetry(config) {
  const tx = transactions.get(config)
  return Boolean(tx && !tx.busy)
}
// Unload retires ownership without altering the durable intent. A pending
// marker must still go through the normal recovery flow on the next load.
function retire(config) {
  lifetimes.set(config, {})
  transactions.delete(config)
}
async function verifyWrite(config, tx, name, raw, wait) {
  if (transactions.get(config) !== tx) return false
  config.set(name, raw)
  for (const ms of [0, 100, 250, 500]) {
    if (transactions.get(config) !== tx) return false
    if (ms) await wait(ms)
    if (transactions.get(config) !== tx) return false
    try {
      if (config.get(name, undefined) === raw) return transactions.get(config) === tx
    } catch {}
  }
  return false
}
async function persist(config, tx, wait) {
  if (tx.busy) return false
  tx.busy = true
  transactions.set(config, tx)
  try {
    for (const [name, raw] of steps(tx)) {
      if (!(await verifyWrite(config, tx, name, raw, wait))) return false
    }
    if (confirmed(config, tx)) {
      transactions.delete(config)
      return true
    }
  } catch {
  } finally {
    tx.busy = false
  }
  return false
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function write(config, value, wait = sleep) {
  const validated = validate(value)
  if (!validated || !read(config)) return false
  return persist(config, transaction(JSON.stringify(validated)), wait)
}
async function retry(config, wait = sleep) {
  const tx = transactions.get(config)
  if (!tx || tx.busy) return false
  // Retry the captured, possibly durable intent, never the current RV switch.
  return persist(config, tx, wait)
}
module.exports = { key, intentKey, validate, read, migrate, write, retry, canRetry, retire }
