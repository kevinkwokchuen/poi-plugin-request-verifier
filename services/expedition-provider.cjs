'use strict'
// Optional, version-qualified readers of already loaded companion modules.
// Never import a companion, activate it, mutate its settings, or send requests.
const path = require('node:path')
const { createHash } = require('node:crypto')
const { applies } = require('../rules/expedition-requirements.cjs')
const requirements = require('../data/expedition-requirements.json')
const definitions = Object.freeze({
  ezexped: {
    name: 'EZ Exped',
    packageName: 'poi-plugin-ezexped',
    version: '1.9.2',
    entry: 'index.es',
    files: [
      'selectors/exped-reqs.es',
      'selectors/fleet-info.es',
      'exped-reqs/index.es',
      'structs/ereq/index.es',
    ],
  },
  'fleet-advisor': {
    name: 'Fleet Advisor',
    packageName: 'poi-plugin-fleet-advisor',
    version: '1.2.3',
    entry: 'index.js',
    files: ['src/domain/expeditions/expeditions.js'],
  },
})
const ids = new WeakMap()
let serial = 0
function token(obj) {
  if (!ids.has(obj)) ids.set(obj, ++serial)
  return ids.get(obj)
}
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
const rate = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const validThreshold = (n) => int(n, 1, 100)
function matches(stock, id) {
  return Array.isArray(stock?.plugins)
    ? stock.plugins.filter((p) => p?.packageName === definitions[id].packageName)
    : []
}
function installedProviders(stock) {
  return Object.keys(definitions).flatMap((id) => {
    const list = matches(stock, id)
    const p = list[0]
    return list.length === 1 && p.isInstalled === true
      ? [{ id, name: typeof p.name === 'string' && p.name.trim() ? p.name : definitions[id].name }]
      : []
  })
}
function preference(stock, selected) {
  const options = installedProviders(stock)
  return (
    options.find((p) => p.id === selected) ??
    options.find((p) => matches(stock, p.id)[0].enabled === true) ?? { id: 'none', name: '' }
  )
}
function metadata(stock, id) {
  if (!definitions[id]) return null
  const list = matches(stock, id)
  const p = list[0]
  return list.length === 1 &&
    p.enabled === true &&
    p.isInstalled === true &&
    p.isRead === true &&
    !p.isBroken &&
    p.needRollback === false &&
    !p.isUpdating &&
    !p.isUninstalling &&
    p.version === definitions[id].version &&
    int(p.timestamp, 1, Number.MAX_SAFE_INTEGER) &&
    typeof p.pluginPath === 'string' &&
    path.isAbsolute(p.pluginPath)
    ? p
    : null
}
function threshold(stock, id, fallback) {
  if (id !== 'ezexped') return validThreshold(fallback) ? fallback : null
  try {
    return active(stock, id)?.target ?? null
  } catch {
    return null
  }
}
function loaded(root, relative) {
  // The host publishes the real plugin path. Exact cache keys only, including
  // in the settings selector: no disk reads, resolution or module activation.
  const file = path.resolve(root, relative)
  const rel = path.relative(root, file)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  const mod = require.cache[file]
  return mod?.loaded === true && mod.filename === file ? mod : null
}
function ownsModules(root, entry, modules) {
  const seen = new Set(),
    pending = [entry]
  while (pending.length) {
    const mod = pending.pop()
    if (seen.has(mod)) continue
    if (!mod?.loaded || require.cache[mod.filename] !== mod || seen.size >= 2048) return false
    seen.add(mod)
    for (const child of mod.children ?? []) {
      const rel = path.relative(root, child.filename)
      if (
        !rel.startsWith('..') &&
        !path.isAbsolute(rel) &&
        !rel.split(path.sep).includes('node_modules')
      )
        pending.push(child)
    }
  }
  return modules.every((mod) => seen.has(mod))
}
function active(stock, id) {
  const p = metadata(stock, id)
  if (!p) return null
  const def = definitions[id],
    root = path.resolve(p.pluginPath),
    entry = loaded(root, def.entry),
    modules = def.files.map((file) => loaded(root, file))
  if (!entry || modules.some((mod) => !mod)) return null
  const exports = entry.exports,
    hooks = ['pluginDidLoad', 'pluginWillUnload']
  if (id === 'ezexped') hooks.push('reducer')
  else hooks.push('getUpdateGate')
  if (
    !exports ||
    !hooks.every((key) => typeof exports[key] === 'function' && exports[key] === p[key]) ||
    !exports.reactClass ||
    !['object', 'function'].includes(typeof exports.reactClass) ||
    exports.reactClass !== p.reactClass ||
    !ownsModules(root, entry, modules)
  )
    return null
  const graph = moduleGraph(root, modules)
  if (!graph) return null
  const identity = [
    root,
    p.timestamp,
    token(entry),
    token(exports),
    token(exports.reactClass),
    ...hooks.map((key) => token(exports[key])),
    graph,
  ]
  let target = null
  if (id === 'ezexped') {
    // The pinned host extends the reducer before calling the entry hook, and
    // unload clears its cache and reducer; EZ sets ready only after its load.
    const ext = stock?.ext?.[def.packageName]?._
    if (ext?.ready !== true) return null
    target = validThreshold(ext.gsRateCustom) ? ext.gsRateCustom : null
  } else {
    // Read-only status from the exact active entry, never acquire its update gate.
    const gate = exports.getUpdateGate()
    if (
      !gate ||
      gate.updateGateCoverage !== 'complete-v1' ||
      typeof gate.instanceId !== 'string' ||
      !gate.instanceId ||
      typeof gate.inspect !== 'function'
    )
      return null
    const status = gate.inspect()
    if (status?.idle !== true || status.reason !== null) return null
    identity.push(gate.instanceId, token(gate), token(gate.inspect))
  }
  return { root, modules, signature: digest(identity), target }
}
function moduleGraph(root, modules) {
  const seen = new Set(),
    pending = [...modules],
    signature = []
  while (pending.length) {
    const mod = pending.pop()
    if (seen.has(mod)) continue
    seen.add(mod)
    if (
      seen.size > 512 ||
      !mod?.loaded ||
      require.cache[mod.filename] !== mod ||
      !mod.exports ||
      !['object', 'function'].includes(typeof mod.exports)
    )
      return null
    signature.push([
      mod.filename,
      token(mod),
      token(mod.exports),
      Object.keys(mod.exports)
        .sort()
        .filter((k) => typeof mod.exports[k] === 'function')
        .map((k) => [k, token(mod.exports[k])]),
    ])
    for (const child of mod.children ?? []) {
      const relative = path.relative(root, child.filename)
      if (!relative.startsWith('..') && !path.isAbsolute(relative)) pending.push(child)
    }
  }
  return digest(signature)
}
function observation(stock, action, state) {
  const { deckId, missionId } = action
  if (
    !state.currentSupply ||
    state.commit !== 'MATCH' ||
    !state.readiness?.length ||
    !int(deckId, 1, 4) ||
    !int(missionId, 1, 999)
  )
    return null
  const deck = stock.info?.fleets?.[deckId - 1]
  const rows = state.readiness
  if (
    deck?.api_id !== deckId ||
    deck.api_mission?.[0] !== 0 ||
    !Array.isArray(deck.api_ship) ||
    deck.api_ship.length !== 6 ||
    rows.length > 6 ||
    !deck.api_ship.every((id, i) => id === (rows[i]?.id ?? -1))
  )
    return null
  const members = []
  for (const row of rows) {
    const ship = stock.info.ships?.[row.id],
      master = stock.const?.$ships?.[row.master]
    if (
      ship?.api_id !== row.id ||
      ship.api_ship_id !== row.master ||
      master?.api_id !== row.master ||
      !int(row.lv, 1, 999) ||
      row.lv !== ship.api_lv ||
      !int(row.cond, 0, 100) ||
      row.cond !== ship.api_cond ||
      !int(row.type, 1, 22) ||
      row.type !== master.api_stype ||
      !Array.isArray(row.slots) ||
      !int(row.drums, 0, 6) ||
      !int(ship.api_fuel, 0, master.api_fuel_max) ||
      !int(ship.api_bull, 0, master.api_bull_max) ||
      !['api_karyoku', 'api_taiku', 'api_taisen', 'api_sakuteki'].every((k) =>
        int(ship[k]?.[0], 0, 999)
      ) ||
      !Array.isArray(ship.api_slot) ||
      ship.api_slotnum !== row.slots.length ||
      ship.api_slot.slice(row.slots.length).some((v) => v !== -1) ||
      row.slots.some((v, i) => ship.api_slot[i] !== v) ||
      ship.api_slot_ex !== row.ex
    )
      return null
    const gear = []
    for (const id of [...row.slots, row.ex].filter((v) => v > 0)) {
      const item = stock.info.equips?.[id],
        m = stock.const?.$equips?.[item?.api_slotitem_id]
      if (
        item?.api_id !== id ||
        m?.api_id !== item.api_slotitem_id ||
        !int(item.api_level, 0, 10) ||
        !Array.isArray(m.api_type)
      )
        return null
      gear.push([item, m])
    }
    members.push({ ship, master, gear, row })
  }
  // A transient digest, not an account identifier or a persisted result.
  return {
    members,
    stamp: digest([
      stock.info.basic?.api_member_id,
      missionId,
      deck,
      members.map(({ ship, master, gear }) => [ship, master, gear]),
    ]),
  }
}
// D2 owner policy: LOS 70 even if the selected companion omits it. For
// known non-air equipment, both pinned models count at least observed LOS;
// positive improvement contributions are not needed for a lower-bound pass.
// With aircraft or unclassified attachments, do not infer an effective LOS.
const nonAirTypes = new Set([
  1, 2, 3, 4, 5, 12, 13, 14, 15, 21, 22, 24, 30, 32, 38, 40, 46, 50, 51, 52, 81, 93, 95,
])
function readIndependentLos(stock, action, state) {
  if (!requirements[action.missionId]?.strictLOS) return null
  try {
    const obs = observation(stock, action, state)
    if (
      !obs ||
      obs.members.some(({ gear }) => gear.some(([, m]) => !nonAirTypes.has(m.api_type[2])))
    )
      return null
    return {
      lower: obs.members.reduce((sum, { ship }) => sum + ship.api_sakuteki[0], 0),
      exact: obs.members.every(({ gear }) => gear.every(([item]) => item.api_level === 0)),
      signature: obs.stamp,
    }
  } catch {
    return null
  }
}
function ezRead(modules, stock, action, obs, target) {
  const [sel, fleet, req, ereq] = modules.map((m) => m.exports)
  const f = fleet.mkFleetInfoSelector(action.deckId)(stock)
  const stage = sel.expedReqsStage2Selector(stock)[action.missionId]
  if (
    !f?.available ||
    f.id !== action.deckId ||
    !stage ||
    stage.id !== action.missionId ||
    f.ships?.length !== obs.members.length
  )
    return null
  // The provider's memoized selector may retain an obsolete result. Check the
  // actual projected fleet, including supplies, levels, stats and attachments.
  if (
    !f.ships.every((s, i) => {
      const { ship, master, gear } = obs.members[i]
      const expected = gear
        .map(([g, m]) => [g.api_id, m.api_id, g.api_level, m.api_type[2], m.api_tais])
        .sort((a, b) => a[0] - b[0])
      const actual = s.equips
        ?.map((g) => [g.rstId, g.mstId, g.level, g.isRecon, g.asw])
        .sort((a, b) => a[0] - b[0])
      return (
        s.rstId === ship.api_id &&
        s.mstId === master.api_id &&
        s.level === ship.api_lv &&
        s.morale === ship.api_cond &&
        s.stype === master.api_stype &&
        s.maxAmmo === master.api_bull_max &&
        s.maxFuel === master.api_fuel_max &&
        s.needResupply ===
          (ship.api_bull !== master.api_bull_max || ship.api_fuel !== master.api_fuel_max) &&
        s.asw === ship.api_taisen[0] &&
        s.antiAir === ship.api_taiku[0] &&
        s.los === ship.api_sakuteki[0] &&
        s.firepower === ship.api_karyoku[0] &&
        JSON.stringify(actual) ===
          JSON.stringify(
            expected.map(([id, m, l, t, a]) => [id, m, l, [10, 11, 41].includes(t), a])
          )
      )
    })
  )
    return null
  const result = req.mapExpedReq(ereq.EReq.computeResult(f, sel.extraSelector(stock)))(stage)
  if (
    result?.id !== action.missionId ||
    !Array.isArray(result.norm) ||
    !result.norm.length ||
    !Array.isArray(result.gs) ||
    ![...result.norm, ...result.gs, result.resupply].every(
      (x) => typeof x?.result?.sat === 'boolean'
    )
  )
    return null
  // Credit only the pinned provider's exact normal predicates for the same mission.
  // Missing, conflicting or differently scoped predicates leave RV's uncertainty intact.
  const statTypes = {
    FP: ['TotalFirepower', 'firepower'],
    AA: ['TotalAntiAir', 'antiAir'],
    ASW: ['TotalAsw', 'asw'],
    LOS: ['TotalLos', 'los'],
  }
  const statChecks = {}
  for (const [stat, required] of Object.entries(requirements[action.missionId]?.stats ?? {})) {
    if (!Object.hasOwn(statTypes, stat)) continue
    const [type, field] = statTypes[stat]
    const checks = result.norm.filter((x) => x.ereq?.type === type)
    if (checks.length === 1 && checks[0].ereq[field] === required)
      statChecks[stat] = checks[0].result.sat
  }
  const normal = result.norm.every((x) => x.result.sat)
  const supplied = result.resupply.result.sat
  if (
    supplied !==
    obs.members.every(
      ({ ship, master }) =>
        ship.api_fuel === master.api_fuel_max && ship.api_bull === master.api_bull_max
    )
  )
    return null
  const gs = result.gs.filter((x) => x.result.extra?.type === 'GSRate')
  const value = gs[0]?.result.extra
  const estimate =
    gs.length === 1 &&
    value.custom === target &&
    rate(value.rate) &&
    gs[0].result.sat === value.rate >= target
      ? Math.min(value.rate, 100)
      : null
  // Non-rate GS predicates are separate provider conditions, not probability.
  // Do not claim a target has been met when a separate condition is unmet.
  return {
    normal,
    supplied,
    estimate,
    statChecks,
    extraConditions: result.gs.filter((x) => x !== gs[0]).every((x) => x.result.sat),
  }
}
function faRead(modules, stock, action, obs) {
  const { evaluateExpedition } = modules[0].exports
  const r = evaluateExpedition(stock, action.deckId, action.missionId)
  if (
    r?.missionId !== action.missionId ||
    r.fleet !== action.deckId ||
    r.fleetBusy ||
    r.ships?.length !== obs.members.length ||
    !r.ships.every(
      (s, i) =>
        s.instanceId === obs.members[i].ship.api_id &&
        s.level === obs.members[i].row.lv &&
        s.morale === obs.members[i].row.cond &&
        s.drums === obs.members[i].row.drums
    ) ||
    !Array.isArray(r.checks) ||
    !r.checks.length ||
    r.checks.some((x) => typeof x.sat !== 'boolean' || x.uncertain) ||
    r.eligible !== r.checks.every((x) => x.sat)
  )
    return null
  const supplied = obs.members.every(
    ({ ship, master }) =>
      ship.api_fuel === master.api_fuel_max && ship.api_bull === master.api_bull_max
  )
  const supplyChecks = r.checks.filter((x) => x.type === 'resupply')
  if (supplyChecks.length !== 1 || supplyChecks[0].sat !== supplied) return null
  const estimate = r.greatSuccess?.estimatedPercent
  const spec = modules[0].exports.DATA?.missions?.[action.missionId]
  const statChecks = {}
  const statTypes = {
    FP: ['firepower', 'totalFirepower'],
    AA: ['antiAir', 'totalAntiAir'],
    ASW: ['asw', 'totalAsw'],
    LOS: ['los', 'totalLos'],
  }
  for (const [stat, required] of Object.entries(requirements[action.missionId]?.stats ?? {})) {
    if (!Object.hasOwn(statTypes, stat)) continue
    const [field, type] = statTypes[stat]
    const checks = r.checks.filter((x) => x.type === type)
    const check = checks[0]
    if (
      spec?.totals?.[field] === required &&
      checks.length === 1 &&
      check.right === required &&
      rate(check.left) &&
      check.sat === check.left >= required &&
      (!check.estimated || (check.uncertain === false && check.sat === true))
    )
      statChecks[stat] = check.sat
  }
  return {
    normal: r.checks.filter((x) => x.type !== 'resupply').every((x) => x.sat),
    supplied,
    estimate: rate(estimate) && estimate <= 100 ? estimate : null,
    ...(spec?.totals ? { statChecks } : {}),
  }
}
function read(stock, action, state, settings) {
  const { id, name } = preference(stock, settings.expeditionProvider)
  let target = id === 'ezexped' ? null : threshold(stock, id, settings.greatSuccessThreshold)
  const unavailable = (reason, signature = null) => ({ id, name, target, reason, signature })
  try {
    if (!applies(action)) return unavailable('excluded')
    const session = active(stock, id)
    if (!session) return unavailable('provider')
    const { modules } = session
    if (id === 'ezexped') target = session.target
    const obs = observation(stock, action, state)
    const signature = digest([session.signature, target, obs?.stamp])
    if (id === 'fleet-advisor') {
      const spec = modules[0].exports.DATA?.missions?.[action.missionId]
      if (!spec) return unavailable('mission', signature)
      if (spec.totals) {
        // The pinned evaluator lazily imports this module. Only read after the
        // companion itself has already loaded it as a child of the evaluator.
        // active() has qualified that entire cached module graph and update gate.
        const stats = loaded(session.root, 'src/domain/expeditions/expedition_stats.js')
        if (
          !stats ||
          !modules[0].children.includes(stats) ||
          typeof stats.exports?.createStatReader !== 'function'
        )
          return unavailable('stat-qualification', signature)
      }
    }
    if (!obs) return unavailable('evidence', signature)
    const outcome =
      id === 'ezexped'
        ? ezRead(modules, stock, action, obs, target)
        : faRead(modules, stock, action, obs)
    const after = active(stock, id)
    if (
      !outcome ||
      observation(stock, action, state)?.stamp !== obs.stamp ||
      after?.signature !== session.signature ||
      (id === 'ezexped' && after.target !== target)
    )
      return unavailable('result', signature)
    return { id, name, target, signature, ...outcome }
  } catch {
    return unavailable('provider-error')
  }
}
module.exports = { installedProviders, preference, threshold, read, readIndependentLos }
