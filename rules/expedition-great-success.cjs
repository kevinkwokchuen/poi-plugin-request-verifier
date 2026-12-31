'use strict'
const { EXP_ACTION } = require('../bridge/request-interpreter.cjs')
const { issue, result } = require('./readiness.cjs')
const table = require('../data/expedition-requirements.json')
const { applies, strictLos } = require('./expedition-requirements.cjs')
function assess(action, state, settings) {
  const mission = table[action.missionId]?.name ?? String(action.missionId)
  if (!applies(action)) return result('EXPED_GREAT_SUCCESS', [])
  const p = state.expeditionProvider
  const values = { mission, provider: p?.name || '—', actual: p?.estimate, required: p?.target }
  let issues = []
  const los = strictLos(action, state)
  const strictObjection = los && los.kind !== 'pass'
  if (p?.normal === false || p?.supplied === false || strictObjection) {
    if (!settings.EXPED_REQUIREMENTS || (p?.normal !== false && !strictObjection))
      issues = [
        issue(
          'Expedition {mission}: Great Success cannot be assessed until requirements and supplies are met.',
          values,
          true
        ),
      ]
  } else if (
    !p ||
    p.reason ||
    p.normal !== true ||
    p.supplied !== true ||
    !Number.isFinite(p.estimate) ||
    p.estimate < 0 ||
    p.estimate > 100 ||
    !Number.isSafeInteger(p.target) ||
    p.target < 1 ||
    p.target > 100
  ) {
    issues = [
      issue('Expedition {mission}: Great Success estimate unavailable ({provider}).', values, true),
    ]
  } else if (p.estimate < p.target) {
    issues = [
      issue(
        'Expedition {mission}: {provider} estimates Great Success at {actual}% (target {required}%).',
        values
      ),
    ]
  }
  if (p?.extraConditions === false && !issues.length)
    issues = [
      issue(
        'Expedition {mission}: {provider} reports additional Great Success conditions not met.',
        values,
        true
      ),
    ]
  return result('EXPED_GREAT_SUCCESS', issues)
}
module.exports = { id: 'EXPED_GREAT_SUCCESS', action: EXP_ACTION, assess }
