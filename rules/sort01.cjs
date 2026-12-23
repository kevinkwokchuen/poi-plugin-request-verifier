'use strict'
// Check heavy damage at sortie departure using the current port state.
// Apply the same HP threshold to the main and escort fleets.
const { ordinaryStart } = require('../engine/projection.cjs')
const { scanTaiha } = require('./taiha.cjs')
const { START } = require('../bridge/request-interpreter.cjs')
const { instanceLabel } = require('../engine/master-data.cjs')
const result = (kind, status, summary, severe = [], uncertain = []) => ({
  kind,
  status,
  summary,
  severe,
  uncertain,
})
function assess(action, state) {
  if (!state || !state.projection)
    return result(
      'confirm',
      'UNKNOWN',
      'SORT01: current captured port and matching stock Poi state not established. Confirm or cancel.'
    )
  const group = state.participation
  const targets = group?.ids ?? [action.deckId]
  if (!group && state.projection.decks.filter((d) => d.id === action.deckId).length !== 1)
    return result(
      'confirm',
      'UNKNOWN',
      'SORT01: participating deck unavailable or ambiguous. Confirm or cancel.'
    )
  // A start can never inherit protection from an earlier sortie.
  const findings = scanTaiha('/kcsapi/api_req_map/start', state.projection, targets)
  const uncertain = findings.uncertain
  const severe = group
    ? findings.severe
    : findings.severe.map(({ id, hp, max }) => ({ id, hp, max }))
  if (group) {
    // Keep observed damage visible even when coverage is incomplete.
    if (
      !group.qualified ||
      !targets.length ||
      uncertain.length ||
      !action.valid ||
      action.action !== START
    )
      return result('confirm', 'UNKNOWN', 'SORT01: participation or HP unconfirmed.', severe, [
        group.reason,
        ...uncertain,
      ])
    if (severe.length)
      return result('confirm', 'KNOWN_RISK', 'SORT01: heavily damaged participating ship.', severe)
    return result(
      'allow',
      'NO_OBJECTION',
      'SORT01: no heavily damaged participant in the checked fleets.'
    )
  }
  const describe = severe
    .map((s) => instanceLabel(state, 'ships', s.id) + ' ' + s.hp + '/' + s.max)
    .join(', ')
  // This is scoped to this SORT01 request. Never upgrade expedition
  // eligibility or carry an inferred mode across an inventory delta.
  const qualified =
    state.commit === 'MATCH' &&
    (state.normalFleet === true || state.ordinaryPort === true) &&
    action.valid === true &&
    action.action === START &&
    ordinaryStart(state.projection, action.deckId, action.areaId, action.mapId)
  if (!qualified) {
    // Observed selected-deck HP remains informative but participant applicability is not qualified.
    return result(
      'confirm',
      'UNKNOWN',
      'SORT01: normal fleet context not positively established.' +
        (describe ? ' Selected deck contains heavily damaged ' + describe + '.' : '') +
        ' Confirm or cancel.',
      severe,
      ['Normal fleet context unqualified', ...uncertain]
    )
  }
  if (severe.length)
    return result(
      'confirm',
      'KNOWN_RISK',
      'SORT01: heavily damaged ' +
        describe +
        (uncertain.length ? '; also ' + uncertain.join('; ') : '') +
        '. Proceed once or cancel.',
      severe,
      uncertain
    )
  if (uncertain.length)
    return result(
      'confirm',
      'UNKNOWN',
      'SORT01: ' + uncertain.join('; ') + '. Confirm or cancel.',
      [],
      uncertain
    )
  return result(
    'allow',
    'NO_OBJECTION',
    'SORT01: no heavily damaged participant in qualified normal fleet; no objection to this rule alone.'
  )
}
module.exports = Object.freeze({ id: 'SORT01', action: START, assess })
