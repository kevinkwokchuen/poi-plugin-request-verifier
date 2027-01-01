'use strict'
// Diagnostic-only bounded categories. Never retain response bodies, request
// parameters, player identifiers, raw endpoints or HP/morale/slot values.
const { PORT, GEAR, REQUIRE, readPaths, startupPath } = require('./runtime-state.cjs')
const airBase = require('./air-base-readiness.cjs')
const fixed = Object.freeze({
  [airBase.MOVE]: 'AIR_MOVE',
  [airBase.PLANE]: 'AIR_PLANE',
  '/kcsapi/api_req_air_corps/set_action': 'AIR_ACTION',
  '/kcsapi/api_req_air_corps/supply': 'AIR_SUPPLY',
  '/kcsapi/api_req_air_corps/change_name': 'AIR_NAME',
  '/kcsapi/api_req_kaisou/slotset': 'SLOT_SET',
  '/kcsapi/api_req_kaisou/slotset_ex': 'SLOT_EX',
  '/kcsapi/api_req_kaisou/slot_deprive': 'SLOT_MOVE',
  '/kcsapi/api_req_kaisou/slot_exchange_index': 'SLOT_SWAP',
  '/kcsapi/api_req_kaisou/unsetslot_all': 'SLOT_CLEAR',
  '/kcsapi/api_req_kaisou/preset_slot_select': 'SLOT_PRESET',
  [PORT]: 'PORT',
  [GEAR]: 'GEAR',
  [REQUIRE]: 'REQUIRE',
  '/kcsapi/api_req_hensei/preset_register': 'PRESET_REGISTER',
  '/kcsapi/api_req_hensei/preset_select': 'PRESET_SELECT',
  '/kcsapi/api_req_mission/return_instruction': 'MISSION_RETURN',
  '/kcsapi/api_req_mission/start': 'MISSION_START',
  '/kcsapi/api_req_hokyu/charge': 'CHARGE',
  '/kcsapi/api_req_map/start': 'SORTIE_START',
  '/kcsapi/api_req_map/next': 'SORTIE_ADVANCE',
  '/kcsapi/api_get_member/ship_deck': 'SHIP_DECK',
  '/kcsapi/api_get_member/ship3': 'SHIP_DETAILS',
  '/kcsapi/api_get_member/deck': 'DECK',
  '/kcsapi/api_get_member/mapinfo': 'MAPINFO',
  '/kcsapi/api_start2/get_data': 'MASTER',
})
function eventCode(path) {
  if (Object.hasOwn(fixed, path)) return fixed[path]
  if (startupPath(path)) return 'STARTUP'
  if (readPaths.includes(path)) return 'READ'
  return 'OTHER'
}
function aggregate(rows, verified) {
  if (rows === undefined) return 'NOT_EVALUATED'
  if (!Array.isArray(rows) || !rows.length) return 'UNAVAILABLE'
  if (rows.every(verified)) return 'VERIFIED'
  return rows.some(verified) ? 'PARTIAL' : 'UNVERIFIED'
}
function ageBucket(from, at) {
  if (!Number.isFinite(from) || !Number.isFinite(at) || at < from) return 'UNKNOWN'
  const age = at - from
  return age < 5000 ? 'UNDER_5S' : age < 30000 ? 'UNDER_30S' : age < 120000 ? 'UNDER_2M' : 'OLDER'
}
const modes = new Set([
  'explicit',
  'explicitUnconfirmed',
  'positive',
  'negative',
  'observed',
  'single',
  'away',
  'empty',
  'unconfirmed',
])
const gearCodes = new Set([
  'PAIRED',
  'REVALIDATED',
  'PORT_MATCHED',
  'RECOVERED',
  'STOCK_ONLY',
  'UNAVAILABLE',
  'QUARANTINED',
  'PENDING',
  'UNCONFIRMED',
])
const gearCode = (code) => (gearCodes.has(code) ? code : 'NONE')
function providerCode(provider) {
  if (!provider) return 'UNAVAILABLE'
  const reason = provider.reason
  if (!reason) return Number.isFinite(provider.estimate) ? 'ASSESSED' : 'NO_ESTIMATE'
  if (reason === 'provider') return 'PROVIDER_UNAVAILABLE'
  if (reason === 'evidence') return 'INCOMPLETE_EVIDENCE'
  if (reason === 'result') return 'RESULT_UNVERIFIED'
  if (reason === 'stat-qualification') return 'STATS_UNVERIFIED'
  return ['provider-error', 'mission', 'excluded'].includes(reason)
    ? reason.toUpperCase().replace('-', '_')
    : 'UNAVAILABLE'
}
function expeditionTrace(state) {
  if (!state?.expeditionGear) return []
  return [
    'expeditionGear=' + gearCode(state.expeditionGear),
    'chargeBefore=' + gearCode(state.chargeGear?.before),
    'chargeAfter=' + gearCode(state.chargeGear?.after),
    'drums=' + aggregate(state.readiness, (row) => Number.isSafeInteger(row?.drums)),
    'providerCheck=' + providerCode(state.expeditionProvider),
  ]
}
const resetReasons = new Set([
  'NONE',
  'GAME_START',
  'NETWORK_ERROR',
  'INVALID_RESULT',
  'EVENT_ERROR',
  'QUEUE_OVERFLOW',
  'ACCOUNT_CHANGED',
  'CONNECTION_FAULT',
  'VIEW_CHANGED',
  'FRAME_CHANGED',
  'NAVIGATION',
  'RENDERER_GONE',
  'DESTROYED',
  'CLOSED',
  'HOST_UNAVAILABLE',
  'ATTACH_FAILED',
])
const resetCode = (code) => (resetReasons.has(code) ? code : 'UNKNOWN')
function createWarningEvidenceTrace(attachedAt = null, since = attachedAt, previous = null) {
  let recent = [],
    port = 'NOT_SEEN',
    lastMatched = null,
    gearExchange = 'NOT_SEEN',
    resetAt = previous?.at ?? null,
    reason = resetCode(previous?.reason ?? 'NONE')
  return {
    reset(at = null, cause = 'UNKNOWN') {
      recent = []
      port = 'NOT_SEEN'
      lastMatched = null
      gearExchange = 'NOT_SEEN'
      resetAt = at
      reason = resetCode(cause)
    },
    record(kind, path, matched, at) {
      try {
        if (kind !== 'request' && kind !== 'response') return
        const code = eventCode(path)
        const entry =
          kind === 'request'
            ? 'REQ_' + code
            : 'RES_' + code + (matched === true ? '_MATCHED' : '_UNCONFIRMED')
        recent.push(entry)
        if (recent.length > 8) recent.shift()
        if (path === GEAR || path === REQUIRE)
          gearExchange =
            code +
            (kind === 'request' ? '_PENDING' : matched === true ? '_MATCHED' : '_UNCONFIRMED')
        if (path === PORT) {
          port = kind === 'request' ? 'PENDING' : matched === true ? 'MATCHED' : 'UNCONFIRMED'
          if (kind === 'response' && matched === true && Number.isFinite(at)) lastMatched = at
        }
      } catch {} // No diagnostic can alter request handling.
    },
    describe(state, initializing, at) {
      const asset = state?.assets
      const fleet = state?.commit === 'MATCH' ? 'MATCHED' : state ? 'UNAVAILABLE' : 'NOT_ASSESSED'
      const gear =
        asset?.gearEvidence && Array.isArray(asset.gear)
          ? 'PAIRED'
          : Array.isArray(asset?.gear)
          ? state.initializationObservation
            ? 'OBSERVED_ONLY'
            : 'STOCK_ONLY'
          : 'UNAVAILABLE'
      const slotCheck = [
        'QUARANTINED',
        'DUPLICATE',
        'ITEM_CONFLICT',
        'MISSING_ITEM',
        'NO_SNAPSHOT',
        'UNCONFIRMED',
        'PORT_ITEMS',
      ].find((code) => state?.readiness?.some((row) => row?.slotCheck === code))
      return [
        'monitorAge=' + (since === null ? 'NONE' : ageBucket(since, at)),
        'resetReason=' + reason,
        'resetAge=' + (resetAt === null ? 'NONE' : ageBucket(resetAt, at)),
        'startup=' + (initializing === true ? 'INITIALIZING' : 'ACTIVE'),
        'attachmentAge=' + (attachedAt === null ? 'NONE' : ageBucket(attachedAt, at)),
        'port=' + port,
        'portAge=' + (lastMatched === null ? 'NONE' : ageBucket(lastMatched, at)),
        'fleet=' + fleet,
        'fleetMode=' + (modes.has(state?.mode) ? state.mode.toUpperCase() : 'UNAVAILABLE'),
        'gear=' + gear,
        'gearExchange=' + gearExchange,
        'morale=' + aggregate(state?.readiness, (s) => Number.isSafeInteger(s?.cond)),
        'slots=' +
          aggregate(
            state?.readiness,
            (s) => Array.isArray(s?.slots) || Array.isArray(s?.occupancy)
          ),
        ...(slotCheck ? ['slotCheck=' + slotCheck] : []),
        ...expeditionTrace(state),
        'recent=' + (recent.join(',') || 'NONE'),
      ].join(' ')
    },
  }
}
module.exports = { createWarningEvidenceTrace }
