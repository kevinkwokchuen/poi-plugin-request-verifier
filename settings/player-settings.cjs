'use strict'
// Session-independent warning preferences. Request validity and evidence qualification remain independent.
const ship = require('../engine/ship-acquisition.cjs'),
  remodel = require('../engine/remodel-opportunity.cjs')
const acquisition = require('../engine/equipment-acquisition.cjs')
const { createHash } = require('node:crypto')
const { legacyFormations, freshFormations, freshRetreats } = require('../rules/leveling.cjs')
const {
  policyKey: key,
  previousActivePolicy,
  previousV11Policy,
  previousV12Policy,
  previousPolicy,
} = require('./settings-keys.cjs')
const [legacyKey, previousKey, v3Key, v4Key, v5Key, v6Key, v7Key, v8Key, v9Key, v10Key] =
  Array.from({ length: 10 }, (_, i) => previousPolicy(i + 1))
// Only a plugin update can enable the seasonal reserve. The clock,
// saved settings and remote events cannot enable it.
const SAURY_RESERVE_AVAILABLE = false
const legacyDefaults = () => ({
  SHIP01: true,
  SHIP01_EXACT: false,
  EQ01: false,
  SHIP03: false,
  shipLevelThreshold: 10,
  EQ04: true,
  shipTotalFloors: {},
  gearTotalFloors: {},
  shipAcquisitionSelection: { exact: [], families: [] },
  remodelOpportunitySelection: [],
  sauryFloor: 0,
  shipCopies: [],
  gearCopies: [],
})
// The V5 key skipTaiha22B now governs all reviewed terminal moves. Retain the saved choice.
const levelingDefaults = () => ({
  enabled: true,
  retreat52: false,
  retreat75: false,
  formations: legacyFormations(),
})
const defaultsV10 = () => ({
  ...legacyDefaults(),
  leveling: levelingDefaults(),
  SORT01: true,
  skipTaiha22B: true,
  damageControl: true,
  SORTIE_SUPPLIES: true,
  EXPED01: true,
  ribbonProtection: true,
  sashProtection: true,
  sauryEnabled: false,
  shipProtection: true,
  gearProtection: true,
  SHIP07: true,
  maruyuProtection: true,
  deProtection: true,
  hpMaterialProtection: true,
  remodelProtection: true,
  EQ02: true,
  protectedEquipmentExcluded: [],
  uncertainConsumption: true,
  gearKeepAll: [],
})
const toggles = [
  'SHIP01',
  'SHIP01_EXACT',
  'EQ01',
  'SHIP03',
  'EQ04',
  'SORT01',
  'skipTaiha22B',
  'damageControl',
  'SORTIE_SUPPLIES',
  'EXPED01',
  'ribbonProtection',
  'sashProtection',
  'sauryEnabled',
  'shipProtection',
  'gearProtection',
  'SHIP07',
  'maruyuProtection',
  'deProtection',
  'hpMaterialProtection',
  'remodelProtection',
  'EQ02',
  'uncertainConsumption',
]
const obj = (x) =>
  x !== null &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(x))
const int = (x, min, max) => Number.isSafeInteger(x) && x >= min && x <= max
const exact = (x, keys) =>
  obj(x) && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k))
function floors(x) {
  return (
    obj(x) &&
    Object.keys(x).length <= 4096 &&
    Object.entries(x).every(([k, v]) => /^[1-9]\d{0,8}$/.test(k) && int(v, 1, 4096))
  )
}
function copies(x) {
  return (
    Array.isArray(x) &&
    x.length <= 4096 &&
    x.every(
      (r) =>
        exact(r, ['id', 'master']) &&
        int(r.id, 1, Number.MAX_SAFE_INTEGER) &&
        int(r.master, 1, 999999999)
    ) &&
    new Set(x.map((r) => r.id)).size === x.length
  )
}
function validateV10(x) {
  if (
    !exact(x, Object.keys(defaultsV10())) ||
    !toggles.every((k) => typeof x[k] === 'boolean') ||
    !int(x.shipLevelThreshold, 1, 999) ||
    !int(x.sauryFloor, 0, 4096) ||
    !floors(x.shipTotalFloors) ||
    !floors(x.gearTotalFloors)
  )
    return null
  const l = x.leveling,
    expected = legacyFormations()
  if (
    !exact(l, ['enabled', 'retreat52', 'retreat75', 'formations']) ||
    typeof l.enabled !== 'boolean' ||
    typeof l.retreat52 !== 'boolean' ||
    typeof l.retreat75 !== 'boolean' ||
    !exact(l.formations, Object.keys(expected)) ||
    !Object.keys(expected).every(
      (map) =>
        exact(l.formations[map], Object.keys(expected[map])) &&
        Object.values(l.formations[map]).every(
          (v) =>
            Array.isArray(v) &&
            v.length <= 6 &&
            new Set(v).size === v.length &&
            [...v].every((id) => int(id, 1, 6))
        )
    )
  )
    return null
  if (
    !exact(x.shipAcquisitionSelection, ['exact', 'families']) ||
    !ship.selection(x.shipAcquisitionSelection) ||
    !Array.isArray(x.remodelOpportunitySelection) ||
    !x.remodelOpportunitySelection.every(
      (r) =>
        exact(r, ['equipment', 'minCarriers']) || exact(r, ['equipment', 'minCarriers', 'sources'])
    ) ||
    !remodel.selection(x.remodelOpportunitySelection)
  )
    return null
  if (
    !Array.isArray(x.gearKeepAll) ||
    x.gearKeepAll.length > 4096 ||
    new Set(x.gearKeepAll).size !== x.gearKeepAll.length ||
    !x.gearKeepAll.every((id) => int(id, 1, 999999999))
  )
    return null
  if (!copies(x.shipCopies) || !copies(x.gearCopies)) return null
  if (x.sauryEnabled && x.sauryFloor === 0) return null
  if (
    !Array.isArray(x.protectedEquipmentExcluded) ||
    x.protectedEquipmentExcluded.length > 176 ||
    new Set(x.protectedEquipmentExcluded).size !== x.protectedEquipmentExcluded.length ||
    !x.protectedEquipmentExcluded.every((id) => acquisition.classify(id) === 'PROTECTED')
  )
    return null
  const raw = JSON.stringify(x)
  if (raw.length > 120000) return null
  const normalized = JSON.parse(raw)
  // Per-form protection includes the last copy of the whole family.
  if (normalized.SHIP01_EXACT) normalized.SHIP01 = false
  return normalized
}
// Store one global settings record and only the per-account copy lists.
// A single serialized write keeps both parts of a panel edit together.
const empty = () => ({ shipCopies: [], gearCopies: [] })
function accountKey(member) {
  if (!/^[1-9][0-9]{0,15}$/.test(String(member))) return null
  // The hash input is part of the saved account identity, so it remains stable across upgrades.
  return createHash('sha256')
    .update('rv-copies:' + member)
    .digest('hex')
}
function storedV10(config, repair = false) {
  // Import only exact previous shapes. Preserve all earlier records for rollback.
  const active = config.get(previousActivePolicy, undefined)
  if (active !== undefined && (typeof active !== 'string' || !active)) return null
  const latest = active === undefined ? config.get(v10Key, null) : active
  const v9 = latest ?? config.get(v9Key, null)
  const v8 = v9 ?? config.get(v8Key, null)
  const v7 = v8 ?? config.get(v7Key, null)
  const current = v7 ?? config.get(v6Key, null)
  const v5 = current === null ? config.get(v5Key, null) : null
  const v4 = current === null && v5 === null ? config.get(v4Key, null) : null
  const v3 = current === null && v5 === null && v4 === null ? config.get(v3Key, null) : null
  const raw = current ?? v5 ?? v4 ?? v3 ?? config.get(previousKey, null)
  const v6Keys = Object.keys(defaultsV10()).filter((k) => k !== 'leveling')
  const v5Keys = v6Keys.filter((k) => k !== 'damageControl')
  const v4Keys = v5Keys.filter((k) => k !== 'skipTaiha22B')
  const v3Keys = v4Keys.filter((k) => k !== 'gearKeepAll')
  const v2Keys = v3Keys.filter((k) => k !== 'SORTIE_SUPPLIES')
  if (raw === null) {
    // Schema V1 never recorded a copy owner. Preserve the old record,
    // carry its global preferences forward, and never guess an owner.
    const prior = config.get(legacyKey, null)
    if (prior === null) return { global: defaultsV10(), accounts: {} }
    if (typeof prior !== 'string' || prior.length > 120000) return null
    let p
    try {
      p = JSON.parse(prior)
    } catch {
      return null
    }
    const old = Object.keys(legacyDefaults()),
      preCopy = old.filter((k) => !['shipCopies', 'gearCopies'].includes(k))
    if (exact(p, old) || exact(p, preCopy))
      p = { ...defaultsV10(), ...p, sauryEnabled: p.sauryFloor > 0 }
    if (exact(p, v2Keys)) p.SORTIE_SUPPLIES = true
    if (exact(p, v3Keys)) p.gearKeepAll = []
    if (exact(p, v4Keys)) p.skipTaiha22B = true
    if (exact(p, v5Keys)) p.damageControl = true
    if (exact(p, v6Keys)) p.leveling = levelingDefaults()
    const normalized = validateV10(p)
    if (!normalized) return null
    return { global: { ...normalized, ...empty() }, accounts: {} }
  }
  if (typeof raw !== 'string' || raw.length > 4000000) return null
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (current === null) {
    if (
      !exact(
        data?.global,
        v5 !== null ? v5Keys : v4 !== null ? v4Keys : v3 !== null ? v3Keys : v2Keys
      )
    )
      return null
    if (v5 === null && v4 === null) {
      if (v3 === null) data.global.SORTIE_SUPPLIES = true
      data.global.gearKeepAll = []
    }
    if (v5 === null) data.global.skipTaiha22B = true
    data.global.damageControl = true
  }
  if (v9 === null && v7 !== null) {
    const prior = data?.global?.leveling
    if (!exact(prior, ['retreat52', 'retreat75', 'formations'])) return null
    // V7 had one flat 7-1 table. V8 had both maps and one ID per node.
    const old = v8 === null ? { '7-1': prior.formations } : prior.formations
    const next = legacyFormations()
    if (!exact(old, v8 === null ? ['7-1'] : Object.keys(next))) return null
    for (const [map, nodes] of Object.entries(old)) {
      if (!exact(nodes, Object.keys(next[map]))) return null
      for (const [node, id] of Object.entries(nodes)) {
        if (!int(id, 0, 6)) return null
        if (id) next[map][node] = [id]
      }
    }
    prior.formations = next
  }
  // Preserve prior tab visibility and active masks. Keep the per-node
  // choices and the two retreat switches independent of the master switch.
  if (latest === null && v7 !== null) {
    const prior = data?.global?.leveling
    if (!exact(prior, ['retreat52', 'retreat75', 'formations'])) return null
    prior.enabled = true
  }
  if (v7 === null) {
    if (!exact(data?.global, v6Keys)) return null
    data.global.leveling = levelingDefaults()
  }
  if (!exact(data, ['global', 'accounts']) || !obj(data.accounts)) return null
  for (const [k, v] of Object.entries(data.accounts)) {
    if (
      !/^[a-f0-9]{64}$/.test(k) ||
      !exact(v, ['shipCopies', 'gearCopies']) ||
      !copies(v.shipCopies) ||
      !copies(v.gearCopies)
    )
      return null
  }
  // Recovery is only for editing. Never arm from a repaired draft or
  // replace an unreadable account map. Keep valid global choices intact.
  let normalized = validateV10(data.global)
  if (!normalized) {
    if (!repair || !obj(data.global)) return null
    const g = data.global,
      base = defaultsV10()
    for (const k of toggles) if (typeof g[k] !== 'boolean') g[k] = base[k]
    if (!int(g.shipLevelThreshold, 1, 999)) g.shipLevelThreshold = base.shipLevelThreshold
    if (!int(g.sauryFloor, 0, 4096)) g.sauryFloor = base.sauryFloor
    if (!g.sauryFloor) g.sauryEnabled = false
    normalized = validateV10(g)
    if (!normalized) return null
    data.recovering = true
  }
  if (normalized.shipCopies.length || normalized.gearCopies.length) return null
  data.global = normalized
  return data
}
const newDefaults = () => ({
  EXPED_REQUIREMENTS: false,
  MODERATE_DAMAGE: false,
  MINOR_DAMAGE: false,
  MORALE: false,
  EMPTY_SHIP: false,
  EMPTY_SLOTS: false,
  moderateThreshold: 1,
  minorThreshold: 1,
  moraleThreshold: 30,
})
const defaultsV11 = () => ({ ...defaultsV10(), ...newDefaults() })
const providerDefaults = () => ({
  EXPED_GREAT_SUCCESS: false,
  expeditionProvider: 'auto',
  greatSuccessThreshold: 95,
})
const defaultsV12 = () => ({ ...defaultsV11(), ...providerDefaults() })
function expandLeveling(l) {
  const formations = freshFormations()
  for (const [map, nodes] of Object.entries(l.formations)) Object.assign(formations[map], nodes)
  return { ...l, formations, retreatNodes: freshRetreats() }
}
const defaults = () => ({ ...defaultsV12(), leveling: expandLeveling(levelingDefaults()) })
function validateV11(x) {
  if (!exact(x, Object.keys(defaultsV11()))) return null
  const fields = newDefaults()
  if (
    Object.keys(fields).some((k) => typeof fields[k] === 'boolean' && typeof x[k] !== 'boolean') ||
    !int(x.moderateThreshold, 1, 12) ||
    !int(x.minorThreshold, 1, 12) ||
    ![20, 30].includes(x.moraleThreshold)
  )
    return null
  const prior = Object.fromEntries(Object.keys(defaultsV10()).map((k) => [k, x[k]]))
  const normalized = validateV10(prior)
  if (!normalized) return null
  return { ...JSON.parse(JSON.stringify(x)), ...normalized }
}
function validateV12(x) {
  if (
    !exact(x, Object.keys(defaultsV12())) ||
    typeof x.EXPED_GREAT_SUCCESS !== 'boolean' ||
    !['auto', 'ezexped', 'fleet-advisor'].includes(x.expeditionProvider) ||
    !int(x.greatSuccessThreshold, 1, 100)
  )
    return null
  const normalized = validateV11(
    Object.fromEntries(Object.keys(defaultsV11()).map((k) => [k, x[k]]))
  )
  if (!normalized) return null
  return { ...JSON.parse(JSON.stringify(x)), ...normalized }
}
// The first V13 profiles stored all 17 maps. Validate and preserve those
// preferences on edit, but never expose retired maps to the chart or planner.
const retiredFormationNodes = {
  '2-1': 'ACDFH',
  '2-2': 'BDEGK',
  '2-3': 'AEFJKMN',
  '3-4': 'ABCGHMNP',
  '3-5': 'BDEFGHK',
  '4-4': 'ABEFGHIK',
  '4-5': 'BDEFGHJKNOST',
  '5-5': 'BCGHJKMNPS',
  '6-5': 'ABCDEFGHIJ',
  '7-2': 'BCEGHIJM',
}
function validate(x) {
  if (!exact(x, Object.keys(defaults()))) return null
  let l = x.leveling
  const expected = freshFormations()
  // R8 and R9 predate 1-6. Add unrestricted choices in memory only. The
  // original payload must still match its confirmation before use.
  if (obj(l?.formations) && !Object.hasOwn(l.formations, '1-6')) {
    l = { ...l, formations: { ...l.formations, '1-6': expected['1-6'] } }
  }
  if (!exact(l?.formations, Object.keys(expected))) {
    for (const [map, nodes] of Object.entries(retiredFormationNodes))
      expected[map] = Object.fromEntries([...nodes].map((node) => [node, []]))
  }
  if (
    !exact(l, ['enabled', 'retreat52', 'retreat75', 'formations', 'retreatNodes']) ||
    !exact(l.retreatNodes, Object.keys(freshRetreats())) ||
    !Object.values(l.retreatNodes).every((v) => typeof v === 'boolean') ||
    !exact(l.formations, Object.keys(expected)) ||
    !Object.keys(expected).every(
      (map) =>
        exact(l.formations[map], Object.keys(expected[map])) &&
        Object.values(l.formations[map]).every(
          (v) =>
            Array.isArray(v) &&
            v.length <= 6 &&
            new Set(v).size === v.length &&
            [...v].every((id) => int(id, 1, 6))
        )
    )
  )
    return null
  const { retreatNodes, ...old } = l
  old.formations = Object.fromEntries(
    Object.keys(legacyFormations()).map((k) => [k, l.formations[k]])
  )
  const normalized = validateV12({ ...x, leveling: old })
  return normalized ? { ...normalized, leveling: JSON.parse(JSON.stringify(l)) } : null
}
function stored(config, repair = false, version = 13) {
  const legacy = version === 11
  const current = config.get(
    legacy ? previousV11Policy : version === 12 ? previousV12Policy : key,
    undefined
  )
  if (current === undefined) {
    if (version === 13) {
      const old = stored(config, repair, 12)
      return old
        ? { ...old, global: { ...old.global, leveling: expandLeveling(old.global.leveling) } }
        : null
    }
    if (!legacy) {
      const old = stored(config, repair, 11)
      return old ? { ...old, global: { ...old.global, ...providerDefaults() } } : null
    }
    const prior = storedV10(config, repair)
    return prior ? { ...prior, global: { ...prior.global, ...newDefaults() } } : null
  }
  const check = legacy ? validateV11 : version === 12 ? validateV12 : validate
  if (typeof current !== 'string' || current.length > 4000000) return null
  let data
  try {
    data = JSON.parse(current)
  } catch {
    return null
  }
  if (!exact(data, ['global', 'accounts']) || !obj(data.accounts)) return null
  let normalized = check(data.global)
  if (!normalized) {
    if (!repair || !obj(data.global)) return null
    const g = data.global,
      base = legacy ? defaultsV11() : version === 12 ? defaultsV12() : defaults()
    for (const k of Object.keys(base))
      if (typeof base[k] === 'boolean' && typeof g[k] !== 'boolean') g[k] = base[k]
    for (const [k, min, max] of [
      ['shipLevelThreshold', 1, 999],
      ['sauryFloor', 0, 4096],
      ['moderateThreshold', 1, 12],
      ['minorThreshold', 1, 12],
    ])
      if (!int(g[k], min, max)) g[k] = base[k]
    if (![20, 30].includes(g.moraleThreshold)) g.moraleThreshold = base.moraleThreshold
    if (!g.sauryFloor) g.sauryEnabled = false
    if (!legacy) {
      if (!['auto', 'ezexped', 'fleet-advisor'].includes(g.expeditionProvider))
        g.expeditionProvider = base.expeditionProvider
      if (!int(g.greatSuccessThreshold, 1, 100))
        g.greatSuccessThreshold = base.greatSuccessThreshold
    }
    normalized = check(g)
    if (!normalized) return null
    data.recovering = true
  }
  if (normalized.shipCopies.length || normalized.gearCopies.length) return null
  data.global = normalized
  for (const [id, v] of Object.entries(data.accounts)) {
    if (
      !/^[a-f0-9]{64}$/.test(id) ||
      !exact(v, ['shipCopies', 'gearCopies']) ||
      !copies(v.shipCopies) ||
      !copies(v.gearCopies)
    )
      return null
  }
  return data
}
// Copy only a valid complete record, preserving all original account and global values.
// On failure, the original remains readable and the next load can retry.
function migrate(config) {
  try {
    const active = config.get(key, undefined)
    if (active !== undefined) {
      const data = stored(config)
      if (!data || !data.global.SHIP01_EXACT || JSON.parse(active).global.SHIP01 !== true)
        return 'CURRENT'
      const raw = JSON.stringify(data)
      if (raw.length > 4000000) return 'UNCONFIRMED'
      if (config.get(key, undefined) !== active) return 'CURRENT'
      config.set(key, raw)
      return config.get(key, null) === raw ? 'MIGRATED' : 'UNCONFIRMED'
    }
    if (
      config.get(previousV12Policy, undefined) === undefined &&
      config.get(previousV11Policy, undefined) === undefined &&
      config.get(previousActivePolicy, undefined) === undefined &&
      !Array.from({ length: 10 }, (_, i) => previousPolicy(i + 1)).some(
        (k) => config.get(k, null) !== null
      )
    )
      return 'NONE'
    const data = stored(config)
    if (!data) return 'INVALID'
    const raw = JSON.stringify(data)
    if (raw.length > 4000000) return 'INVALID'
    if (config.get(key, undefined) !== undefined) return 'CURRENT'
    config.set(key, raw)
    return config.get(key, null) === raw ? 'MIGRATED' : 'UNCONFIRMED'
  } catch {
    return 'UNCONFIRMED'
  }
}
function read(config, member, repair = false) {
  try {
    const data = stored(config, repair)
    if (!data) return null
    return validate({ ...data.global, ...data.accounts[accountKey(member)] })
  } catch {
    return null
  }
}
async function writeVerified(
  config,
  draft,
  member,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
) {
  const p = validate(draft),
    id = accountKey(member)
  if (!p || (!id && (p.shipCopies.length || p.gearCopies.length))) return 'INVALID'
  let raw
  try {
    const data = stored(config, true)
    if (!data) return 'WRITE_FAILED'
    const { accounts } = data
    // A recovery draft can contain empty defaultsV10 for the current account.
    // Preserve every account on this write. Normal edits resume after recovery.
    if (id && !data.recovering) {
      if (p.shipCopies.length || p.gearCopies.length)
        accounts[id] = { shipCopies: p.shipCopies, gearCopies: p.gearCopies }
      else delete accounts[id]
    }
    raw = JSON.stringify({ global: { ...p, ...empty() }, accounts })
    if (raw.length > 4000000) return 'INVALID'
    config.set(key, raw)
  } catch {
    return 'WRITE_FAILED'
  }
  for (const ms of [0, 100, 250, 500]) {
    if (ms) await wait(ms)
    try {
      if (config.get(key, null) === raw) return 'SAVED'
    } catch {}
  }
  return 'READBACK_FAILED'
}
function settings(policy) {
  const p = validate(policy)
  if (!p) return null
  // Route both lists through the same loss calculation, retaining independent opt-outs.
  const gearKeepAll = p.gearProtection ? p.gearKeepAll : []
  const rareEnabled = p.EQ02 && p.protectedEquipmentExcluded.length < 176
  // Opt-outs apply to individual criteria. Request validity is checked separately.
  return {
    ...p,
    playerPolicyOptOut: true,
    ITEM_USE: p.ribbonProtection || p.sashProtection,
    ITEM_RIBBON: p.ribbonProtection || p.sashProtection,
    ITEM_GOAL: SAURY_RESERVE_AVAILABLE && p.sauryEnabled,
    SHIP05: p.shipProtection && Object.keys(p.shipTotalFloors).length > 0,
    SHIP02:
      p.shipProtection &&
      p.shipAcquisitionSelection.exact.length + p.shipAcquisitionSelection.families.length > 0,
    SHIP_COPY: p.shipProtection && p.shipCopies.length > 0,
    EQ06: p.gearProtection && Object.keys(p.gearTotalFloors).length > 0,
    GEAR_COPY: p.gearProtection && p.gearCopies.length > 0,
    SHIP_REMODEL_OPPORTUNITY:
      p.remodelProtection && remodel.selection(p.remodelOpportunitySelection).length > 0,
    SHIP07: p.SHIP07 && (p.maruyuProtection || p.deProtection || p.hpMaterialProtection),
    gearKeepAll,
    rareEnabled,
    EQ02: rareEnabled || gearKeepAll.length > 0,
    SHIP08: p.uncertainConsumption,
    sauryEnabled: SAURY_RESERVE_AVAILABLE && p.sauryEnabled,
    sauryFloor: SAURY_RESERVE_AVAILABLE && p.sauryEnabled ? p.sauryFloor : 0,
  }
}
function stamp(config, member) {
  const p = read(config, member)
  return p === null ? null : JSON.stringify(p)
}
module.exports = Object.freeze({
  key,
  defaults,
  toggles: [
    ...toggles,
    ...Object.keys(newDefaults()).filter((k) => typeof newDefaults()[k] === 'boolean'),
    'EXPED_GREAT_SUCCESS',
  ],
  validate,
  migrate,
  read,
  writeVerified,
  settings,
  stamp,
  SAURY_RESERVE_AVAILABLE,
})
