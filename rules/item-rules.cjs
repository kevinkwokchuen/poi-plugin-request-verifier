'use strict'
// Item IDs are distinct from equipment master IDs and owned equipment IDs.
const { ITEM_ACTION } = require('../bridge/request-interpreter.cjs')
const { positive } = require('../engine/asset-projection.cjs')
const { instanceLabel, lookup } = require('../engine/master-data.cjs')
const actions = Object.freeze([ITEM_ACTION]),
  ribbons = new Set([98, 99])
const names = Object.freeze({ 68: '秋刀魚', 98: '海色リボン', 99: '白たすき' })
function unqualifiedReason(action, state) {
  const items = state?.assets?.items
  if (
    !items ||
    !Array.isArray(items.rows) ||
    !Number.isFinite(items.observedAt) ||
    performance.now() - items.observedAt < 0
  )
    return 'fresh observed use-item stock missing'
  const rows = items.rows.filter((r) => r.id === action.itemId)
  if (rows.length !== 1 || !Number.isSafeInteger(rows[0].count) || rows[0].count < 0)
    return 'selected item stock missing or ambiguous'
  // Current game evidence does not establish consumption, preview, or target eligibility.
  return 'exact exchange/force branch unqualified; no preview or commitment inference'
}
const result = (id, risk = [], unknown = [], pass = 'No objection to this rule') => ({
  kind: risk.length || unknown.length ? 'confirm' : 'allow',
  status: risk.length ? 'KNOWN_RISK' : unknown.length ? 'UNKNOWN' : 'NO_OBJECTION',
  summary: id + ': ' + (risk.length || unknown.length ? [...risk, ...unknown].join('; ') : pass),
  severe: risk,
  uncertain: unknown,
})
// Known item identities alone cannot establish the selected exchange or target.
// Even a zero force flag can leave the item consumption decision unresolved.
function hazard(action, state) {
  const n = lookup(state, 'useitems', action.itemId)?.name ?? names[action.itemId]
  if (!ribbons.has(action.itemId)) return null
  const a = state?.assets,
    now = performance.now(),
    f = a?.fleetEvidence?.observedAt,
    decks = a?.fleet?.decks,
    port = a?.port
  let target = 'nominal flagship unresolved'
  if (Number.isFinite(f) && now - f >= 0 && Array.isArray(decks) && Array.isArray(port)) {
    const fs = decks.filter((d) => d.id === 1),
      id = fs.length === 1 ? fs[0].slots?.[0] : null
    if (
      positive(id) &&
      fs[0].slots.filter((x) => x === id).length === 1 &&
      decks.filter((d) => Array.isArray(d.slots) && d.slots.includes(id)).length === 1 &&
      port.filter((s) => s.id === id).length === 1
    )
      target =
        'observed nominal flagship ' +
        instanceLabel(state, 'ships', id) +
        ' (actual application target not verified)'
  }
  return (
    'HIGH PRIORITY - ' +
    n +
    ' possible irreversible enhancement/replacement; ' +
    target +
    '; attachment, actual endpoint effects and exchange commitment unqualified'
  )
}
function rule(id) {
  return Object.freeze({
    id,
    actions,
    assess(action, state, settings) {
      // Named opt-outs apply only to the selected ribbon identity, not unrelated items.
      if (
        (action.itemId === 98 && settings.ribbonProtection === false) ||
        (action.itemId === 99 && settings.sashProtection === false)
      )
        return result(id, [], [], 'Player disabled this item warning')
      // Only the selected saury retention goal applies at the selection screen.
      // Unknown flags are not evidence of preview or commitment.
      if (action.itemId === 68 && id !== 'ITEM_GOAL')
        return result(
          id,
          [],
          [],
          'No independent ribbon or protected-item objection to saury; quest retention evaluated separately'
        )
      if (id === 'ITEM_GOAL' && action.itemId !== 68)
        return result(id, [], [], 'No applicable saury retention goal')
      if (id === 'ITEM_GOAL' && action.itemId === 68) {
        if (!positive(settings.sauryFloor))
          return result(id, [], [], 'No player-selected saury retention goal')
        const issue = unqualifiedReason(action, state),
          name = lookup(state, 'useitems', 68)?.name ?? '\u79cb\u5200\u9b5a'
        return result(
          id,
          [],
          [
            'REMINDER - ' +
              name +
              ' quest reserve ' +
              settings.sauryFloor +
              '; ' +
              issue +
              '; preserve enough before use',
          ]
        )
      }
      const issue = unqualifiedReason(action, state)
      const h = id === 'ITEM_USE' ? hazard(action, state) : null
      return result(id, [], [...(h ? [h] : []), issue])
    },
  })
}
const use = rule('ITEM_USE'),
  goal = rule('ITEM_GOAL'),
  ribbon = rule('ITEM_RIBBON')
module.exports = Object.freeze({ use, goal, ribbon })
