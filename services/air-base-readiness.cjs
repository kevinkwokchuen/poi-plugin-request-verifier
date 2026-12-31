'use strict'
// These are mutations, never passive reads. An air-base reply cannot establish
// ship condition. Keep the prior port observations separate while RV's usual
// mutation fallback reconciles the roster and inventory.
const { stockMatches } = require('./runtime-delta.cjs')
const { retain } = require('../engine/readiness-evidence.cjs')
const MOVE = '/kcsapi/api_req_air_corps/change_deployment_base'
const PLANE = '/kcsapi/api_req_air_corps/set_plane'
const applies = (path) => path === MOVE || path === PLANE
const windowMs = 30000
const id = (n) => (typeof n === 'string' || Number.isSafeInteger(n)) && /^[1-9]\d{0,8}$/.test(n)
function selector(path, fields) {
  if (!applies(path) || !id(fields?.api_area_id) || !id(fields.api_base_id)) return null
  if (path === MOVE && (!id(fields.api_base_id_src) || !id(fields.api_item_id))) return null
  if (path === PLANE && !id(fields.api_squadron_id)) return null
  const parts = [
    fields.api_area_id,
    fields.api_base_id,
    fields.api_base_id_src,
    fields.api_item_id,
    fields.api_squadron_id,
  ]
  // Compare only bounded selectors echoed in Poi's postBody, never the request.
  if (
    !parts.every(
      (v) =>
        v === undefined ||
        ((typeof v === 'string' || Number.isSafeInteger(v)) &&
          /^-?\d{1,10}(,-?\d{1,10}){0,3}$/.test(v))
    )
  )
    return null
  return parts.join(':')
}
function begin(event, prior, observations, now) {
  const key = selector(event.path, event.body)
  if (
    !key ||
    !observations?.size ||
    prior.commit !== 'MATCH' ||
    !Number.isFinite(now) ||
    event.method !== 'POST' ||
    !Number.isSafeInteger(event.time) ||
    event.time < 0
  )
    return null
  return {
    key,
    path: event.path,
    time: event.time,
    started: now,
    observations,
    before: { projection: prior.projection, ships: prior.assets.port, flag: prior.flag },
  }
}
function unchanged(hold, stock, now) {
  const elapsed = now - hold.started
  if (!(elapsed >= 0 && elapsed <= windowMs) || !stockMatches(hold.before, stock)) return false
  // A conflicting observation, even one later reverted, ends this hold.
  const count = hold.observations.size
  return retain(hold.observations, stock)?.size === count
}
function matches(hold, event, onMoveConflict) {
  const { body, path, postBody, time } = event
  if (
    path !== hold.path ||
    event.method !== 'POST' ||
    !Number.isSafeInteger(time) ||
    time < hold.time ||
    time - hold.time > windowMs ||
    selector(path, postBody) !== hold.key ||
    !body ||
    (body.api_result !== undefined && body.api_result !== 1)
  )
    return false
  if (path === MOVE) {
    const bases = body.api_base_items
    if (!Array.isArray(bases) || bases.length !== 2) return false
    const src = Number(postBody.api_base_id_src),
      dst = Number(postBody.api_base_id),
      area = Number(postBody.api_area_id)
    const [a, b] = bases
    const paired =
      (a?.api_rid === src && b?.api_rid === dst) || (b?.api_rid === src && a?.api_rid === dst)
    if (!paired) return false
    // Base IDs are local to an area. Some replies omit the area on either row.
    if (
      src === dst ||
      bases.some((row) => row.api_area_id !== undefined && row.api_area_id !== area)
    ) {
      onMoveConflict?.()
      return false
    }
    return true
  }
  const planes = body.api_plane_info
  if (!Array.isArray(planes) || !planes.length || planes.length > 4) return false
  const squadrons = Array.from(planes, (p) => p?.api_squadron_id)
  return (
    squadrons.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 4) &&
    new Set(squadrons).size === squadrons.length &&
    squadrons.includes(Number(postBody.api_squadron_id))
  )
}
module.exports = Object.freeze({ MOVE, PLANE, applies, begin, unchanged, matches })
