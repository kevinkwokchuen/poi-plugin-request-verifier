'use strict'
// Ship family relationships.
// No current availability, exclusivity, rarity, server ownership rules or protection membership inferred.
const data = require('../data/ship-acquisition-data.json')
const positive = (n) => Number.isSafeInteger(n) && n > 0
const familyByMember = new Map(),
  families = new Map()
for (const [key, raw] of Object.entries(data.families)) {
  const root = Number(key)
  if (
    !positive(root) ||
    String(root) !== key ||
    !Array.isArray(raw) ||
    !raw.includes(root) ||
    !raw.every(positive) ||
    new Set(raw).size !== raw.length
  )
    throw Error('Invalid ship family data')
  const group = Object.freeze({ root, members: Object.freeze([...raw]) })
  families.set(root, group)
  for (const id of raw) {
    if (familyByMember.has(id)) throw Error('Overlapping ship family data')
    familyByMember.set(id, group)
  }
}
if (families.size !== 332 || familyByMember.size !== 875)
  throw Error('Ship acquisition identity mismatch')
const family = (id) => familyByMember.get(id) ?? null
// A setting explicitly chooses exact master forms and/or accepted family roots.
// Missing selection is UNKNOWN; empty selection is explicit no acquisition objection, not safety.
function selection(config) {
  if (
    !config ||
    !Array.isArray(config.exact) ||
    !Array.isArray(config.families) ||
    config.exact.length > 4096 ||
    config.families.length > families.size ||
    !config.exact.every(positive) ||
    !config.families.every((id) => families.has(id)) ||
    new Set(config.exact).size !== config.exact.length ||
    new Set(config.families).size !== config.families.length
  )
    return null
  const exact = new Set(config.exact),
    roots = new Set(config.families)
  return Object.freeze({
    classify(id) {
      if (!positive(id)) return 'UNKNOWN'
      if (exact.has(id)) return 'SELECTED'
      const f = family(id)
      if (f && roots.has(f.root)) return 'SELECTED'
      if (!f && roots.size) return 'UNKNOWN'
      return 'NOT_SELECTED'
    },
  })
}
module.exports = Object.freeze({ family, selection })
