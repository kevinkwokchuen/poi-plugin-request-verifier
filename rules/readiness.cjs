'use strict'
const { START } = require('../bridge/request-interpreter.cjs')
const issue = (key, values = {}, unknown = false) => ({ key, values, unknown })
function result(id, issues) {
  const known = issues.some((x) => !x.unknown)
  return {
    kind: issues.length ? 'confirm' : 'allow',
    status: known ? 'KNOWN_RISK' : issues.length ? 'UNKNOWN' : 'NO_OBJECTION',
    summary:
      id + ': ' + (issues.length ? 'Check selected fleet.' : 'No objection to this rule alone.'),
    severe: [],
    uncertain: [],
    issues,
  }
}
const ids = ['MORALE', 'EMPTY_SHIP', 'EMPTY_SLOTS']
const rule = (id) => ({
  id,
  action: START,
  assess(action, state, settings) {
    const ships = state.readiness,
      issues = []
    if (!ships?.length) return result(id, [issue('Readiness evidence unavailable.', {}, true)])
    for (const s of ships) {
      const ship = '#' + s.id
      if (id === 'MORALE') {
        if (s.cond === null) issues.push(issue('Morale not verified for {ship}.', { ship }, true))
        else if (s.cond < settings.moraleThreshold)
          issues.push(
            issue('{ship}: observed morale {actual} (threshold {required}).', {
              ship,
              actual: s.cond,
              required: settings.moraleThreshold,
            })
          )
      } else {
        const occupied =
          s.slots?.map((x) => x !== -1) ?? (id === 'EMPTY_SLOTS' ? s.occupancy : null)
        if (!occupied) {
          issues.push(issue('Equipment slots not verified for {ship}.', { ship }, true))
          continue
        }
        const empty = !!s.slots && !occupied.some(Boolean) && s.ex <= 0
        if (id === 'EMPTY_SHIP' && empty)
          issues.push(issue('{ship}: no equipment fitted.', { ship }))
        if (id === 'EMPTY_SLOTS' && !(empty && settings.EMPTY_SHIP)) {
          const slots = occupied.flatMap((filled, i) => (filled ? [] : [i + 1]))
          if (slots.length)
            issues.push(
              issue('{ship}: empty equipment slots {slots}.', { ship, slots: slots.join(', ') })
            )
        }
      }
    }
    return result(id, issues)
  },
})
module.exports = { rules: ids.map(rule), issue, result }
