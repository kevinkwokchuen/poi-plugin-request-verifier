'use strict'
// Same-session projected owned IDs, not master records. Only investment and attachment facts.
const positive = (n) => Number.isSafeInteger(n) && n > 0,
  int = (n) => (Number.isSafeInteger(n) ? n : null)
// Poi indexify uses api_id. Preserve the distinction between a missing
// dictionary and an observed empty one. Fleet arrays are positional.
const indexedEntry = (key, row) => positive(row?.api_id) && String(row.api_id) === key
function indexedRows(dict, limit) {
  if (!dict || typeof dict !== 'object' || Array.isArray(dict)) return null
  const keys = Object.keys(dict)
  if (keys.length > limit || keys.some((k) => !indexedEntry(k, dict[k]))) return null
  return keys.map((k) => dict[k])
}
function projectShipFacts(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 2048) return null
  const out = rows.map((s) => ({
    id: s?.api_id,
    master: int(s?.api_ship_id),
    lv: int(s?.api_lv),
    fuel: int(s?.api_fuel),
    bull: int(s?.api_bull),
    locked: int(s?.api_locked),
    slotnum: int(s?.api_slotnum),
    slots: Array.isArray(s?.api_slot) ? s.api_slot.map(int) : null,
    ex: int(s?.api_slot_ex),
    lockedEquip: int(s?.api_locked_equip),
  }))
  if (
    out.some((s) => !positive(s.id) || !positive(s.master)) ||
    new Set(out.map((s) => s.id)).size !== out.length
  )
    return null
  return out.sort((a, b) => a.id - b.id)
}
function gearFrom(rows) {
  if (!Array.isArray(rows) || rows.length > 8192) return null
  const out = rows.map((e) => ({
    id: e?.api_id,
    master: int(e?.api_slotitem_id),
    stars: int(e?.api_level),
    locked: int(e?.api_locked),
    ...(Object.hasOwn(e ?? {}, 'api_alv') ? { proficiency: int(e.api_alv) } : {}),
  }))
  if (
    out.some((e) => !positive(e.id) || !positive(e.master)) ||
    new Set(out.map((e) => e.id)).size !== out.length
  )
    return null
  return out.sort((a, b) => a.id - b.id)
}
const equal = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b)
module.exports = Object.freeze({
  indexedEntry,
  indexedRows,
  gearFrom,
  equal,
  positive,
  projectShipFacts,
})
