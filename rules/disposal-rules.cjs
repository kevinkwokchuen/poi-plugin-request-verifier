'use strict'
// Check ship levels and equipment investment separately from acquisition and reserve rules.
const { GEAR_ACTION, SHIP_ACTION, MOD_ACTION } = require('../bridge/request-interpreter.cjs')
const { positive } = require('../engine/asset-projection.cjs')
const { ownedLabel } = require('../engine/master-data.cjs')
const { qualifiedModern } = require('../engine/equipment-acquisition.cjs')
const result = (kind, status, summary, severe = [], uncertain = []) => ({
  kind,
  status,
  summary,
  severe,
  uncertain,
})
const risk = (label, summary, ids = []) =>
  result('confirm', 'KNOWN_RISK', label + ': ' + summary, ids)
const unknown = (label, summary) =>
  result('confirm', 'UNKNOWN', label + ': ' + summary, [], [summary])
const no = (label, summary) =>
  result('allow', 'NO_OBJECTION', label + ': ' + summary + ' No objection to this rule alone.')
const validLock = (n) => n === 0 || n === 1
const validStar = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10
// Read visible positive instance references even from a malformed row. These
// can invalidate a conflicting attachment, never establish a confirmed loss.
function attachmentReferences(s) {
  return [
    ...(Array.isArray(s?.slots) ? s.slots.filter(positive) : []),
    ...(positive(s?.ex) ? [s.ex] : []),
  ]
}
function attachments(s) {
  if (
    !s ||
    !Array.isArray(s.slots) ||
    !Number.isSafeInteger(s.slotnum) ||
    s.slotnum < 0 ||
    s.slots.length < s.slotnum ||
    s.slots.some((id) => id !== -1 && !positive(id)) ||
    (s.ex !== -1 && s.ex !== 0 && !positive(s.ex))
  )
    return null
  const ids = attachmentReferences(s)
  return new Set(ids).size === ids.length ? ids : null
}
const shipInvestment = Object.freeze({
  id: 'SHIP03',
  actions: Object.freeze([SHIP_ACTION, MOD_ACTION]),
  assess(action, state, settings) {
    const label = 'SHIP03',
      threshold = settings?.shipLevelThreshold,
      p = state?.assets?.port
    if (!positive(threshold) || !Array.isArray(p))
      return unknown(
        label,
        'Configured level threshold or corroborated ship roster unavailable. Confirm or cancel.'
      )
    const by = new Map(p.map((s) => [s.id, s])),
      found = [],
      uncertain = []
    for (const id of action.ids) {
      const s = by.get(id)
      if (!s || !positive(s.lv)) {
        uncertain.push('#' + id + ' ship/level unknown')
        continue
      }
      if (s.lv >= threshold) found.push(s)
      if (!validLock(s.locked) || s.locked === 1)
        uncertain.push('#' + id + ' native lock/eligibility unresolved')
    }
    if (found.length)
      return risk(
        label,
        'Selected ship investment at/above Lv' +
          threshold +
          ': ' +
          found.map((s) => ownedLabel(state, 'ships', s) + ' Lv' + s.lv).join(', ') +
          (uncertain.length ? '; ' + uncertain.join('; ') : '') +
          (action.action === MOD_ACTION
            ? '. Potential material loss if consumed; proceed once or cancel.'
            : '. Potential loss if discarded; proceed once or cancel.'),
        found.map((s) => ({ id: s.id, level: s.lv }))
      )
    if (uncertain.length) return unknown(label, uncertain.join('; ') + '. Confirm or cancel.')
    return no(label, 'Selected ship levels below configured Lv' + threshold + '.')
  },
})
const gearInvestment = Object.freeze({
  id: 'EQ04',
  actions: Object.freeze([GEAR_ACTION, SHIP_ACTION, MOD_ACTION]),
  assess(action, state, settings) {
    const label = 'EQ04',
      p = state?.assets?.port,
      g = state?.assets?.gear
    if (!Array.isArray(g))
      return unknown(label, 'Matching equipment inventory unavailable. Confirm or cancel.')
    const byGear = new Map(g.map((e) => [e.id, e]))
    if (action.action === GEAR_ACTION) {
      // Native eligibility and unrelated ships cannot change the selected stars.
      const found = [],
        uncertain = []
      for (const id of action.ids) {
        const e = byGear.get(id)
        if (!e || !validStar(e.stars)) uncertain.push('#' + id + ' item/stars unknown')
        else if (e.stars >= 6) found.push(e)
      }
      if (found.length)
        return risk(
          label,
          'Selected improved equipment: ' +
            found.map((e) => ownedLabel(state, 'gear', e) + ' ★' + e.stars).join(', ') +
            (uncertain.length ? '; ' + uncertain.join('; ') : '') +
            '. Investment at risk if scrapped; proceed once or cancel.',
          found.map((e) => ({ id: e.id, stars: e.stars }))
        )
      if (uncertain.length) return unknown(label, uncertain.join('; ') + '. Confirm or cancel.')
      return no(label, 'Selected gear ★0–5; investment-only protection does not object.')
    }
    if (!Array.isArray(p))
      return unknown(label, 'Matching ship inventory unavailable. Confirm or cancel.')
    const byShip = new Map(p.map((s) => [s.id, s]))
    const candidates = new Map(),
      uncertain = []
    for (const id of action.ids) {
      const s = byShip.get(id),
        ids = attachments(s)
      if (!s || !ids) {
        uncertain.push('#' + id + ' attachment coverage unknown')
        continue
      }
      if (
        !validLock(s.locked) ||
        s.locked === 1 ||
        !validLock(s.lockedEquip) ||
        s.lockedEquip === 1
      )
        uncertain.push('#' + id + ' native lock or attached lock unresolved')
      for (const itemId of ids) {
        const e = byGear.get(itemId)
        if (!e || !validStar(e.stars) || !validLock(e.locked)) {
          uncertain.push('#' + itemId + ' attached item data unknown')
          continue
        }
        if (candidates.has(itemId)) {
          uncertain.push('Conflicting attachment #' + itemId)
          continue
        }
        candidates.set(itemId, e)
        if (e.locked === 1) uncertain.push('#' + itemId + ' attached lock')
      }
    }
    // The explicit disposal flag governs equipment loss only.
    // It does not establish eligibility or the outcome of a transaction.
    const qualified =
      action.action === SHIP_ACTION ||
      (action.action === MOD_ACTION && qualifiedModern(action, settings))
    if (!qualified || !['RETAIN', 'DISCARD'].includes(action.discard))
      uncertain.push('Equipment discard flag/variant unqualified')
    const high = [...candidates.values()].filter((e) => e.stars >= 6)
    if (high.length) {
      const seen = new Map()
      let complete = true
      for (const ship of p) {
        const ids = attachments(ship)
        if (!ids) {
          complete = false
          uncertain.push('Roster attachment coverage incomplete')
          continue
        }
        for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1)
      }
      const coherent = complete && high.every((e) => seen.get(e.id) === 1)
      if (!coherent) uncertain.push('Nested improved equipment assignment conflicts')
      const desc = high.map((e) => ownedLabel(state, 'gear', e) + ' ★' + e.stars).join(', ')
      if (qualified && action.discard === 'DISCARD' && coherent)
        return result(
          'confirm',
          'KNOWN_RISK',
          label +
            ': improved attached equipment ' +
            desc +
            ' at risk if discarded' +
            (uncertain.length ? '; ' + uncertain.join('; ') : '') +
            '. Proceed once or cancel.',
          high.map((e) => ({ id: e.id, stars: e.stars })),
          uncertain
        )
      if (!qualified || action.discard !== 'RETAIN' || !coherent)
        uncertain.push(
          'Possible nested investment loss: ' + desc + ' (retention/discard context unresolved)'
        )
    }
    if (uncertain.length) return unknown(label, uncertain.join('; ') + '. Confirm or cancel.')
    return no(
      label,
      high.length
        ? 'Documented retain flag: no nested destruction objection to improvement investment alone; recovery/eligibility not inferred.'
        : 'Resolved normal and expansion attachments contain no ★6+ item; nested outcome not assumed.'
    )
  },
})
module.exports = Object.freeze({
  shipInvestment,
  gearInvestment,
  attachments,
  attachmentReferences,
})
