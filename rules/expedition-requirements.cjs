'use strict'
const { EXP_ACTION } = require('../bridge/request-interpreter.cjs')
const { issue, result } = require('./readiness.cjs')
const table = require('../data/expedition-requirements.json')
const applies = (action) => !['33', '34'].includes(table[action.missionId]?.name)
// Documentary-qualified CVE forms. Positive intrinsic ASW is host evidence,
// not proof that a new carrier satisfies the server expedition role.
const CVE = new Set([
  526, 380, 529, 884, 382, 889, 534, 381, 536, 544, 396, 707, 560, 883, 888, 894, 899, 925, 930,
])
const types = {
  DE: [1],
  DD: [2],
  CL: [3],
  CT: [21],
  CA: [5],
  CVL: [7],
  BBV: [10],
  AV: [16],
  AS: [20],
  S: [1, 2],
  'CV*': [7, 11, 16, 18],
  'SS*': [13, 14],
}
function matches(s, type) {
  return type === 'CVE'
    ? s.type === 7 && CVE.has(s.master) && (s.intrinsicAsw === undefined || s.intrinsicAsw > 0)
    : types[type]?.includes(s.type)
}
function branch(ships, req) {
  const roles = req
    ? req.split(' ').flatMap((t) => {
        const m = /^([A-Z*]+)(\d+)$/.exec(t)
        if (!m) throw Error('Invalid role')
        return Array(Number(m[2])).fill(m[1])
      })
    : []
  function assign(at, used) {
    if (at === roles.length) return true
    return ships.some(
      (s, i) => !used.includes(i) && matches(s, roles[at]) && assign(at + 1, [...used, i])
    )
  }
  return assign(0, [])
}
const alternatives = ['DD1 DE3', 'CL1 DE2', 'CT1 DE2', 'CVE1 DD2', 'CVE1 DE2']
function composition(s, r) {
  if (r.leader && s[0].type !== null && !matches(s[0], r.leader)) return false
  if (s.some((x) => x.type === null)) return null
  if (r.name === '43') {
    const leader = s[0],
      rest = s.slice(1)
    return matches(leader, 'CVL') &&
      (branch(rest, 'CL1 DD4') ||
        alternatives.some((x) => branch(rest, x)) ||
        (matches(leader, 'CVE') && ['DD2', 'DE2'].some((x) => branch(rest, x))))
      ? true
      : null
  }
  if (r.name === '44')
    return s.filter((x) => matches(x, 'CV*')).length >= 2 && branch(s, 'AV1 CL1 S2')
  if (r.name === 'D1') return branch(s, 'AV1 DD4') ? true : null
  if (r.name === 'B3')
    return !branch(s, r.roles) ? false : s.filter((x) => matches(x, 'DD')).length >= 2 ? true : null
  if (branch(s, r.roles)) return true
  if (['4', '5', '9', '42', 'A3', 'A4', 'A5', 'A6'].includes(r.name))
    return alternatives.some((x) => branch(s, x)) ? true : null
  return false
}
function providerStatPassed(provider, stat) {
  return (
    ['ezexped', 'fleet-advisor'].includes(provider?.id) &&
    !provider.reason &&
    provider.normal === true &&
    provider.statChecks?.[stat] === true
  )
}
function strictLos(a, state) {
  const r = table[a.missionId]
  if (!r?.strictLOS) return null
  const local = state.expeditionLos
  const required = r.stats.LOS
  if (Number.isSafeInteger(local?.lower) && local.lower >= 0) {
    if (local.lower >= required) return { kind: 'pass' }
    if (local.exact === true) return { kind: 'fail', actual: local.lower, required }
  }
  if (providerStatPassed(state.expeditionProvider, 'LOS')) return { kind: 'pass' }
  return { kind: 'unknown' }
}
function assess(a, state) {
  const r = table[a.missionId],
    s = state.readiness,
    issues = []
  const mission = r?.name ?? String(a.missionId)
  const add = (key, values = {}, unknown = false) =>
    issues.push(issue(key, { mission, ...values }, unknown))
  if (!applies(a)) return result('EXPED_REQUIREMENTS', [])
  if (!r || !s?.length || s.length > 6) {
    add('Expedition {mission}: requirements unverified.', {}, true)
    return result('EXPED_REQUIREMENTS', issues)
  }
  if (r.exact ? s.length !== r.count : s.length < r.count)
    add('Expedition {mission}: ship count {actual}/{required}.', {
      actual: s.length,
      required: r.count,
    })
  if (!Number.isSafeInteger(s[0].lv) || s[0].lv < 1)
    add('Expedition {mission}: requirements unverified.', {}, true)
  else if (r.level && s[0].lv < r.level)
    add('Expedition {mission}: flagship level {actual}/{required}.', {
      actual: s[0].lv,
      required: r.level,
    })
  else if (r.name === '15' && s[0].lv === 8)
    add('Expedition {mission}: requirements unverified.', {}, true)
  if (r.total) {
    if (s.some((x) => !Number.isSafeInteger(x.lv) || x.lv < 1))
      add('Expedition {mission}: requirements unverified.', {}, true)
    else {
      const actual = s.reduce((t, x) => t + x.lv, 0)
      if (actual < r.total)
        add('Expedition {mission}: total level {actual}/{required}.', { actual, required: r.total })
    }
  }
  const c = composition(s, r)
  if (c !== true)
    add(
      c === false
        ? 'Expedition {mission}: ship composition does not meet requirements.'
        : 'Expedition {mission}: ship composition unverified.',
      {},
      c === null
    )
  if (r.drums) {
    // Count both items and distinct ships. Bounds are independently decisive:
    // a proven shortage is a risk, a proven minimum is sufficient, otherwise unknown.
    const bounds = s.map((x) =>
      Number.isSafeInteger(x.drums) && x.drums >= 0 && x.drums <= 6
        ? { min: x.drums, max: x.drums }
        : x.drumBounds ?? { min: 0, max: 6 }
    )
    const minDrums = bounds.reduce((n, x) => n + x.min, 0)
    const maxDrums = bounds.reduce((n, x) => n + x.max, 0)
    const minShips = bounds.filter((x) => x.min > 0).length
    const maxShips = bounds.filter((x) => x.max > 0).length
    const [carriers, required] = r.drums
    if (maxShips < carriers || maxDrums < required) {
      if (minShips === maxShips && minDrums === maxDrums)
        add('Expedition {mission}: drums {drums}/{required}, carriers {ships}/{carriers}.', {
          drums: minDrums,
          required,
          ships: minShips,
          carriers,
        })
      else
        add('Expedition {mission}: at most {drums}/{required} drums on {ships}/{carriers} ships.', {
          drums: maxDrums,
          required,
          ships: maxShips,
          carriers,
        })
    } else if (minShips < carriers || minDrums < required)
      add('Expedition {mission}: drum requirements unverified.', {}, true)
  }
  const provider = state.expeditionProvider
  const los = strictLos(a, state)
  const unverified = Object.entries(r.stats).filter(([stat]) =>
    stat === 'LOS' && los ? los.kind === 'unknown' : !providerStatPassed(provider, stat)
  )
  if (unverified.length) {
    const requirements = unverified.map(([stat, value]) => stat + ' ≥ ' + value).join(', ')
    add(
      'Expedition {mission}: effective stat requirements unverified ({requirements}).',
      { requirements },
      true
    )
  }
  if (los?.kind === 'fail')
    add('Expedition {mission}: LOS {actual}/{required}.', {
      actual: los.actual,
      required: los.required,
    })
  if (state.expeditionProvider?.normal === false)
    add(
      'Expedition {mission}: {provider} reports unmet expedition requirements.',
      {
        provider: state.expeditionProvider.name,
      },
      true
    )
  return result('EXPED_REQUIREMENTS', issues)
}
module.exports = { id: 'EXPED_REQUIREMENTS', action: EXP_ACTION, assess, applies, strictLos }
