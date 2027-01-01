'use strict'
const { SHIP_ACTION, MOD_ACTION, QUEST_ACTION } = require('../bridge/request-interpreter.cjs')
const { attachments } = require('../rules/disposal-rules.cjs')
const { qualifiedModern } = require('./equipment-acquisition.cjs')
const equipmentRules = new Set(['EQ01', 'EQ02', 'EQ04', 'EQ06', 'GEAR_COPY', 'SHIP08'])
// Scope equipment loss before any rule asks for the owned equipment index.
// Material ships only. The modernization recipient is not consumed.
function applicable(ruleList, a, state, settings) {
  if (a.action !== SHIP_ACTION && a.action !== MOD_ACTION) return ruleList
  const qualified = a.action === SHIP_ACTION || qualifiedModern(a, settings)
  if (qualified && a.discard === 'RETAIN') return ruleList.filter((r) => !equipmentRules.has(r.id))
  const ships = state?.assets?.port
  const byId = new Map((ships ?? []).map((s) => [s.id, s]))
  const empty =
    byId.size === ships?.length &&
    a.ids.every((id) => {
      const s = byId.get(id)
      return s && [0, null].includes(s.lockedEquip) && attachments(s)?.length === 0
    })
  if (empty) return ruleList.filter((r) => !equipmentRules.has(r.id))
  return ruleList
}
const { select } = require('./criteria.cjs')
const verdict = (kind, status, summary) => ({ kind, status, summary, severe: [], uncertain: [] })
// Shared pure policy computation; no request gate or network authority.
function evaluateAction({ action, state, settings }) {
  if (!action?.valid)
    return verdict(
      'cancel',
      'INVALID_REQUEST',
      'RV: ' + (action?.reason ?? 'Invalid action') + '; cancel.'
    )
  const criteria = applicable(select(action.action, settings), action, state, settings)
  // A valid quest claim has no ship or equipment criteria. Missing quest
  // metadata cannot introduce a fallback warning in the empty set.
  if (!criteria.length)
    return action.action === QUEST_ACTION || settings?.playerPolicyOptOut === true
      ? verdict(
          'allow',
          'NO_OBJECTION',
          'RV: no enabled warning for this validated request; no safety or eligibility assertion.'
        )
      : verdict(
          'confirm',
          'UNKNOWN',
          'RV: no enabled qualified criterion for this action. Confirm or cancel.'
        )
  const results = criteria.map((rule) => ({
    ...rule.assess(action, state, settings),
    ruleId: rule.id,
  }))
  // Generic priority aggregation; no rule can waive a second independently applicable objection.
  if (results.some((r) => r.kind === 'cancel')) return combine(results, 'cancel', 'INVALID_REQUEST')
  if (results.some((r) => r.kind === 'confirm'))
    return combine(
      results,
      'confirm',
      results.some((r) => r.status === 'KNOWN_RISK') ? 'KNOWN_RISK' : 'UNKNOWN'
    )
  if (results.every((r) => r.kind === 'allow' && r.status === 'NO_OBJECTION'))
    return combine(results, 'allow', 'NO_OBJECTION')
  return verdict('confirm', 'UNKNOWN', 'RV: criterion result unsupported. Confirm or cancel.')
}
function combine(results, kind, status) {
  // Prioritize every objection over no-objection boilerplate. Keep every active objection
  // represented within the existing 600-character relay envelope, including large batches.
  const objections = results
    .filter((r) => r.status !== 'NO_OBJECTION')
    .sort((a, b) => Number(b.status === 'KNOWN_RISK') - Number(a.status === 'KNOWN_RISK'))
  const compact = (r) =>
    r.summary
      .replace(/ No objection to this rule alone\./g, '')
      .replace(/ Confirm or cancel\./g, '')
      .replace(/ Potential loss if discarded; proceed once or cancel\./g, '')
      .replace(/ Investment at risk if scrapped; proceed once or cancel\./g, '')
      .replace(/Selected ship investment at\/above /g, 'Investment >= ')
      .replace(/retention\/discard semantics not fully qualified/g, 'nested outcome unqualified')
  const parts = objections.length ? objections.map(compact) : results.map(compact)
  const tail =
    objections.length && results.length > objections.length
      ? ' | Other enabled rules: no objection.'
      : ''
  const limit = 600 - tail.length - 3 * (parts.length - 1)
  let left = limit
  const bounded = parts.map((part, i) => {
    const cap = Math.floor(left / (parts.length - i))
    const out = part.length > cap ? part.slice(0, Math.max(0, cap - 1)) + '…' : part
    left -= out.length
    return out
  })
  // Do not shorten a case when the complete summary fits the relay.
  const full = parts.join(' | ') + tail
  return {
    kind,
    status,
    summary: full.length <= 600 ? full : bounded.join(' | ') + tail,
    severe: results.flatMap((r) => r.severe),
    uncertain: results.flatMap((r) => r.uncertain),
    ...(kind === 'confirm'
      ? {
          presentationNotices: objections.map(
            ({
              ruleId,
              status,
              summary,
              severe,
              uncertain,
              possibleCosts,
              shipLossIds,
              gearLossIds,
              supplyRows,
              issues,
            }) => ({
              ruleId,
              status,
              summary,
              severe,
              uncertain,
              ...(issues?.length ? { issues } : {}),
              ...(supplyRows?.length ? { supplyRows } : {}),
              ...(shipLossIds?.length ? { shipLossIds } : {}),
              ...(gearLossIds?.length ? { gearLossIds } : {}),
              ...(possibleCosts?.length ? { possibleCosts } : {}),
            })
          ),
        }
      : {}),
  }
}
module.exports = Object.freeze({ evaluateAction })
