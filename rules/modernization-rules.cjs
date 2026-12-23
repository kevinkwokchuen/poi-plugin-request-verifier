'use strict'
// These exact forms cover known material uses. They cannot establish
// current eligibility or determine the meaning of api_limited_feed_type.
const { SHIP_ACTION, MOD_ACTION } = require('../bridge/request-interpreter.cjs')
const { positive } = require('../engine/asset-projection.cjs')
const { attachments } = require('./disposal-rules.cjs')
const { ownedLabel } = require('../engine/master-data.cjs')
const M = new Set([163, 402])
const DE = new Set([
  517, 518, 584, 585, 524, 525, 531, 540, 570, 565, 611, 905, 612, 904, 551, 552, 895, 921, 922,
  637, 638, 898, 376, 377, 378, 379, 616, 617, 909, 910, 926, 979, 383, 384, 385, 386, 678, 679,
  684, 685, 701, 712, 714, 728, 730,
])
const FOREIGN = new Set([998, 999, 973, 978, 738, 739])
// These form IDs apply to modernization materials only.
// Special target, pair/single and seasonal eligibility remain unqualified.
// Master type 1 and UI family ties qualify a protective warning only.
const KAMOI = new Set([162, 499, 500]),
  MIZUHO = new Set([451, 348])
const labelFor = (master) =>
  M.has(master)
    ? 'Maruyu'
    : DE.has(master)
    ? 'coastal defense'
    : FOREIGN.has(master)
    ? 'foreign coastal defense (utility unqualified)'
    : null
const no = (id, s) => ({
  kind: 'allow',
  status: 'NO_OBJECTION',
  summary: id + ': ' + s,
  severe: [],
  uncertain: [],
})
const unk = (id, s) => ({
  kind: 'confirm',
  status: 'UNKNOWN',
  summary: id + ': ' + s,
  severe: [],
  uncertain: [s],
})
const risk = (id, s) => ({
  kind: 'confirm',
  status: 'KNOWN_RISK',
  summary: id + ': ' + s,
  severe: [s],
  uncertain: [],
})
function resolve(action, state) {
  const p = state?.assets?.port
  if (!Array.isArray(p) || p.some((s) => !positive(s?.id) || !positive(s?.master))) return null
  const by = new Map(p.map((s) => [s.id, s]))
  if (by.size !== p.length) return null
  const materials = action.ids.map((id) => by.get(id))
  if (materials.some((s) => !s)) return null
  const target = action.action === MOD_ACTION ? by.get(action.targetId) : null
  if (action.action === MOD_ACTION && !target) return null
  return { materials, target }
}

// Uncertain Equipment Loss concerns actual missing attachment evidence.
const context = Object.freeze({
  id: 'SHIP08',
  actions: Object.freeze([SHIP_ACTION, MOD_ACTION]),
  assess(action, state) {
    if (action.discard === 'RETAIN') return no('SHIP08', 'Material equipment is retained.')
    const matched = resolve(action, state)
    if (!matched)
      return unk('SHIP08', 'Target or material roster unresolved; no target loss assumed')
    const gear = new Set((state?.assets?.gear ?? []).map((row) => row.id))
    for (const ship of matched.materials) {
      const ids = attachments(ship)
      if (!ids || (!ids.length && ship.lockedEquip === 1) || ids.some((id) => !gear.has(id)))
        return unk('SHIP08', 'Material equipment identity unresolved')
    }
    return no('SHIP08', 'Material equipment identified. Evaluate saved protections separately.')
  },
})
const utility = Object.freeze({
  id: 'SHIP07',
  actions: Object.freeze([SHIP_ACTION, MOD_ACTION]),
  assess(action, state, settings) {
    const r = resolve(action, state)
    if (!r) return unk('SHIP07', 'Material identity or target context unresolved')
    const special = r.materials.filter(
      (s) =>
        labelFor(s.master) &&
        (M.has(s.master) ? settings.maruyuProtection !== false : settings.deProtection !== false)
    )
    const conditional =
      settings.hpMaterialProtection === false
        ? []
        : r.materials.filter((s) => KAMOI.has(s.master) || MIZUHO.has(s.master))
    if (!special.length) {
      if (action.action === MOD_ACTION && conditional.length)
        return unk(
          'SHIP07',
          conditional
            .map(
              (s) =>
                ownedLabel(state, 'ships', s) +
                (KAMOI.has(s.master) ? ' 神威 family' : ' 瑞穂 family')
            )
            .join(', ') +
            '; documented conditional HP material opportunity; target compatibility, pair/single trigger and actual eligibility unqualified'
        )
      return no('SHIP07', 'No mapped special material in bounded adopted disposal-protection scope')
    }
    const names = special
      .map((s) => ownedLabel(state, 'ships', s) + ' ' + labelFor(s.master))
      .join(', ')
    if (special.some((s) => FOREIGN.has(s.master)))
      return unk('SHIP07', names + '; utility/eligibility unqualified')
    if (action.action === SHIP_ACTION)
      return risk('SHIP07', 'Potential special-material waste: ' + names)
    return unk('SHIP07', names + '; target capacity/combination/utility not qualified')
  },
})
module.exports = Object.freeze({ context, utility })
