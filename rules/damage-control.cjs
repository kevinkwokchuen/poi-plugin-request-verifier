'use strict'
// The post-battle reply confirms what remains fitted. Resolve owned IDs
// against Poi's current equipment inventory when assessing heavy damage.
const { hp, same } = require('../engine/sortie-hp.cjs')
function slots(ship) {
  const count = ship?.api_slotnum,
    normal = ship?.api_slot,
    extra = ship?.api_slot_ex
  if (
    !Number.isInteger(count) ||
    count < 0 ||
    count > 5 ||
    !Array.isArray(normal) ||
    ![count, 5].includes(normal.length) ||
    (![0, -1].includes(extra) && !hp(extra))
  )
    return null
  for (let i = 0; i < normal.length; i++)
    if (normal[i] !== -1 && (i >= count || !hp(normal[i]))) return null
  return [count, ...normal, extra]
}
function count(counts, id) {
  if (hp(id)) counts.set(id, (counts.get(id) ?? 0) + 1)
}
function assignments(ships) {
  const counts = new Map()
  for (const ship of ships) {
    if (Array.isArray(ship?.api_slot)) for (const id of ship.api_slot) count(counts, id)
    count(counts, ship?.api_slot_ex)
  }
  return counts
}
function refresh(m, stock, index) {
  const observed = new Map()
  for (const r of m.rows) {
    if (!r) continue
    const reply = slots(index.get(r.id))
    if (
      !reply ||
      reply[0] !== m.slotCounts.get(r.id) ||
      !same(reply, slots(stock.info.ships[r.id]))
    )
      continue
    observed.set(r.id, reply)
  }
  // Count the whole reply, including rows that did not match Poi. A later
  // store update alone cannot resolve a duplicate in this reply.
  return { observedSlots: observed, replyAssignments: assignments(index.values()) }
}
function statuses(m, stock, severe) {
  const out = new Map()
  if (!m.observedSlots || !severe.length) return out
  const currentAssignments = assignments(Object.values(stock.info.ships))
  const records = new Map()
  for (const item of Object.values(stock.info.equips ?? {})) count(records, item?.api_id)
  for (const { id } of severe) {
    const current = m.observedSlots.get(id)
    if (!same(current, slots(stock.info.ships[id]))) continue
    let state = 'none'
    for (const key of current.slice(1).filter(hp)) {
      const item = stock.info.equips?.[key]
      if (
        m.replyAssignments?.get(key) !== 1 ||
        currentAssignments.get(key) !== 1 ||
        records.get(key) !== 1 ||
        item?.api_id !== key ||
        !hp(item.api_slotitem_id)
      ) {
        state = 'unknown'
        continue
      }
      if (item.api_slotitem_id === 42 || item.api_slotitem_id === 43) {
        state = 'equipped'
        break
      }
    }
    out.set(id, state)
  }
  return out
}
module.exports = { refresh, statuses }
