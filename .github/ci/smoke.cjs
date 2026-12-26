'use strict'

const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const path = require('node:path')
const load = createRequire(path.resolve('package.json'))

const pkg = load('./package.json')
// poi selects the panel by ID and resolves the tab header by package name.
const another = {
  id: 'poi-plugin-example',
  packageName: 'poi-plugin-example',
  name: 'Example',
  displayIcon: 'fa/compass',
}
const selected = { ...pkg.poiPlugin, packageName: pkg.name, displayIcon: pkg.poiPlugin.icon }
const plugins = [another, selected]
const activePluginName = selected.id
const header = plugins.find((p) => p.packageName === activePluginName) ?? plugins[0] ?? {}
assert.equal(header.name, 'Request Verifier')
assert.equal(header.displayIcon, 'fa/shield-halved')

const locale = load('./locale.cjs')
const english = load('./i18n/en-US.json')
for (const language of ['en-US', 'ja-JP', 'ko-KR', 'zh-CN', 'zh-TW']) {
  globalThis.window = { language }
  const dict = load('./i18n/' + language + '.json')
  assert.equal(locale.language(), language)
  assert.deepEqual(Object.keys(dict).sort(), Object.keys(english).sort())
  for (const key of Object.keys(english)) {
    assert.equal(typeof dict[key], 'string')
    assert.equal(locale.t(key), dict[key] || english[key])
  }
}
globalThis.window = { language: 'unknown' }
assert.equal(locale.language(), 'en-US')
delete globalThis.window

const { contextOk, uniqueView, selectView, viewState, findFrame } = load(
  './services/host-check.cjs'
)
const managed = path.resolve('plugins')
const extra = path.resolve('plugins-extra')
const noop = () => {}
const timers = {
  addEventListener: noop,
  removeEventListener: noop,
  setTimeout: noop,
  clearTimeout: noop,
  setInterval: noop,
  clearInterval: noop,
}
const configContract = { get: noop, set: noop }
const view = {
  ...timers,
  isConnected: true,
  isReady: () => true,
  getURL: () => 'https://play.games.dmm.com/game/kancolle',
  getBoundingClientRect: noop,
  getAttribute: noop,
  setAttribute: noop,
  hasAttribute: noop,
  removeAttribute: noop,
  classList: { add: noop, remove: noop },
}
const gameUrl = 'https://' + load('./data/servers.json')[0] + '/kcs2/index.php'
const frame = { url: gameUrl, executeJavaScript: noop }
const frames = [{ url: 'about:blank' }, frame]
view.getWebContents = () => ({ mainFrame: { framesInSubtree: frames } })
const document = { querySelectorAll: () => [view], createElement: noop, body: { append: noop } }
const host = {
  ...timers,
  document,
  performance: { timeOrigin: 1000, now: () => 0 },
  isMain: true,
  POI_VERSION: '12.0.1',
  PLUGIN_PATH: managed,
  PLUGIN_EXTRA_PATH: extra,
}
const hostState = { layout: { webview: { ref: view } }, info: {}, const: {}, sortie: {} }
const store = { getState: () => hostState, subscribe: () => noop, dispatch: noop }
const renderer = {
  type: 'renderer',
  platform: 'win32',
  arch: 'x64',
  versions: { electron: '44.0.0' },
}
const dir = path.join(managed, 'node_modules', pkg.name)
const ok = (w = host, p = renderer, d = dir, st = store, cf = configContract) =>
  contextOk(w, p, d, st, cf)
for (const platform of ['win32', 'darwin', 'linux']) {
  for (const arch of ['x64', 'arm64']) {
    for (const [poi, electron] of [
      ['12.0.1', '44.0.0'],
      ['12.0.2', '44.1.0'],
      ['13.0.0', '50.0.0'],
      ['100.0.0', '101.0.0'],
    ]) {
      assert.equal(
        ok({ ...host, POI_VERSION: poi }, { ...renderer, platform, arch, versions: { electron } }),
        true
      )
    }
  }
}
assert.equal(ok({ ...host, POI_VERSION: '12.0.1+build' }), true)
for (const POI_VERSION of [
  '12.0.0',
  '11.99.99',
  '12.0.1-beta.1',
  '12.0',
  'v12.0.1',
  'garbage',
  undefined,
]) {
  assert.equal(ok({ ...host, POI_VERSION }), false)
}
for (const w of [
  { ...host, isMain: false },
  { ...host, isSafeMode: true },
  { ...host, PLUGIN_PATH: undefined },
  { ...host, PLUGIN_PATH: 'plugins' },
  { ...host, addEventListener: undefined },
  { ...host, document: {} },
  { ...host, performance: {} },
  { ...host, clearInterval: undefined },
]) {
  assert.equal(ok(w), false)
}
for (const proc of [
  { ...renderer, type: 'browser' },
  { ...renderer, versions: {} },
  { ...renderer, versions: { electron: 'bad' } },
])
  assert.equal(ok(host, proc), false)
for (const bad of [
  path.join(extra, 'node_modules', pkg.name),
  path.join(managed, 'node_modules', 'other-plugin'),
  process.cwd(),
  'node_modules/' + pkg.name,
])
  assert.equal(ok(host, renderer, bad), false)
for (const st of [
  {},
  { ...store, subscribe: undefined },
  { ...store, dispatch: undefined },
  { ...store, getState: () => ({}) },
  {
    ...store,
    getState: () => {
      throw Error()
    },
  },
])
  assert.equal(ok(host, renderer, dir, st), false)
for (const cf of [{}, { get: noop }, { set: noop }])
  assert.equal(ok(host, renderer, dir, store, cf), false)
assert.equal(
  ok(host, renderer, dir, {
    ...store,
    getState: () => ({ ...hostState, layout: { webview: { ref: null } } }),
  }),
  true
)
assert.equal(uniqueView(host, store), view)
assert.equal(selectView(host, store), view)
assert.deepEqual(findFrame(view), { frame, origin: new URL(gameUrl).origin })
for (const rows of [[], [view, view], [{ ...view }]]) {
  const w = { ...host, document: { ...document, querySelectorAll: () => rows } }
  assert.equal(selectView(w, store), null)
}
view.isReady = () => false
assert.equal(viewState(host, store, view), 'WAITING')
assert.equal(selectView(host, store), null)
view.isReady = () => true
view.getURL = () => 'https://example.invalid/'
assert.equal(selectView(host, store), null)
view.getURL = () => 'https://play.games.dmm.com/game/kancolle'
for (const badFrames of [
  [],
  [frame, { ...frame }],
  [{ ...frame, executeJavaScript: undefined }],
  [{ ...frame, detached: true }],
  [{ ...frame, isDestroyed: () => true }],
  [{ ...frame, url: 'https://example.invalid/kcs2/index.php' }],
  [{ ...frame, url: gameUrl.replace('/kcs2', '/other') }],
  [{ ...frame, url: gameUrl.replace('/kcs2', ':1234/kcs2') }],
  null,
]) {
  view.getWebContents = () => ({ mainFrame: { framesInSubtree: badFrames } })
  assert.equal(findFrame(view), null)
}
view.getWebContents = () => {
  throw Error()
}
assert.equal(findFrame(view), null)
console.log(
  'Host capability matrix, incompatible API, managed location and exact game-context checks passed'
)

const { assess } = load('./rules/sortie-supplies.cjs')
const ship = { id: 1, master: 10, fuel: 15, bull: 20 }
const state = {
  commit: 'MATCH',
  flag: 0,
  assets: {
    port: [ship],
    master: { ships: [{ id: 10, fuel: 15, ammo: 20 }] },
    fleet: { decks: [{ id: 1, mission: [0, 0], slots: [1, -1, -1, -1, -1, -1] }] },
  },
}
const departure = () => assess({ deckId: 1 }, state)
assert.equal(departure().status, 'NO_OBJECTION')
ship.fuel = 12
ship.bull = 19
assert.equal(departure().status, 'KNOWN_RISK')
assert.deepEqual(departure().severe[0].shortages, ['Fuel 12/15', 'Ammunition 19/20'])
delete state.assets.master
assert.equal(departure().status, 'UNKNOWN')
assert.equal(departure().kind, 'confirm')
console.log('Locale lookup, host restrictions and departure checks passed')

const policy = load('./settings/player-settings.cjs')
const keys = load('./settings/settings-keys.cjs')
const { createHash } = require('node:crypto')
const accountId = (id) =>
  createHash('sha256')
    .update('rv-copies:' + id)
    .digest('hex')
const account77 = { shipCopies: [{ id: 2, master: 12 }], gearCopies: [{ id: 25, master: 1 }] }
const account88 = { shipCopies: [{ id: 3, master: 13 }], gearCopies: [] }
const canonical = {
  global: {
    ...policy.defaults(),
    shipLevelThreshold: 42,
    EXPED01: false,
    skipTaiha22B: false,
    damageControl: false,
  },
  accounts: { [accountId('77')]: account77, [accountId('88')]: account88 },
}
canonical.global.leveling.retreat52 = true
canonical.global.leveling.formations['7-1'].D = [2, 4]
canonical.global.leveling.formations['3-2'].C = [1, 5]
function fixture(entries = []) {
  const values = new Map(entries),
    writes = []
  const config = {
    get: (key, fallback) => (values.has(key) ? values.get(key) : fallback),
    set: (key, value) => {
      writes.push([key, value])
      values.set(key, value)
    },
  }
  return { values, writes, config }
}
const legacyV1Fields = [
  'SHIP01',
  'SHIP01_EXACT',
  'EQ01',
  'SHIP03',
  'shipLevelThreshold',
  'EQ04',
  'shipTotalFloors',
  'gearTotalFloors',
  'shipAcquisitionSelection',
  'remodelOpportunitySelection',
  'sauryFloor',
  'shipCopies',
  'gearCopies',
]
function legacyVersion(version) {
  const value = structuredClone(canonical),
    g = value.global
  for (const key of ['EXPED_GREAT_SUCCESS', 'expeditionProvider', 'greatSuccessThreshold'])
    delete g[key]
  if (version < 11)
    for (const key of [
      'EXPED_REQUIREMENTS',
      'MODERATE_DAMAGE',
      'MINOR_DAMAGE',
      'MORALE',
      'EMPTY_SHIP',
      'EMPTY_SLOTS',
      'moderateThreshold',
      'minorThreshold',
      'moraleThreshold',
    ])
      delete g[key]
  if (version === 1) {
    const flat = Object.fromEntries(legacyV1Fields.map((k) => [k, g[k]]))
    Object.assign(flat, account77)
    return flat
  }
  if (version < 3) delete g.SORTIE_SUPPLIES
  if (version < 4) delete g.gearKeepAll
  if (version < 5) delete g.skipTaiha22B
  if (version < 6) delete g.damageControl
  if (version < 7) delete g.leveling
  if (version >= 7 && version < 10) {
    delete g.leveling.enabled
    if (version < 9) {
      const forms = Object.fromEntries(
        Object.entries(g.leveling.formations).map(([map, nodes]) => [
          map,
          Object.fromEntries(
            Object.entries(nodes).map(([node, choices]) => [node, choices[0] ?? 0])
          ),
        ])
      )
      g.leveling.formations = version === 7 ? forms['7-1'] : forms
    }
  }
  return value
}
assert.equal(keys.policyKey, 'plugin.poi-plugin-request-verifier.playerPolicyV12')
for (let version = 1; version <= 10; version++) {
  const old = keys.previousPolicy(version),
    raw = JSON.stringify(legacyVersion(version)),
    f = fixture([[old, raw]])
  const before = ['77', '88', '99'].map((id) => policy.read(f.config, id))
  assert.ok(before.every(Boolean), 'Legacy schema ' + version + ' must be readable')
  assert.equal(before[0].shipLevelThreshold, 42)
  assert.deepEqual(before[0].shipCopies, version === 1 ? [] : account77.shipCopies)
  assert.deepEqual(before[1].shipCopies, version === 1 ? [] : account88.shipCopies)
  assert.deepEqual(before[2].shipCopies, [])
  assert.equal(policy.migrate(f.config), 'MIGRATED')
  assert.deepEqual(
    f.writes.map(([k]) => k),
    [keys.policyKey]
  )
  assert.equal(f.values.get(old), raw)
  assert.deepEqual(
    ['77', '88', '99'].map((id) => policy.read(f.config, id)),
    before
  )
  if (version === 10) assert.deepEqual(JSON.parse(f.values.get(keys.policyKey)), canonical)
  assert.equal(policy.migrate(f.config), 'CURRENT')
  assert.equal(f.writes.length, 1)
}
// The two last-ship counting modes are mutually exclusive. Prefer per-form
// protection for records that previously enabled both, without losing copies.
for (const combined of [false, true]) {
  for (const separate of [false, true]) {
    const record = structuredClone(canonical)
    Object.assign(record.global, { SHIP01: combined, SHIP01_EXACT: separate })
    const expected = structuredClone(record)
    expected.global.SHIP01 = combined && !separate
    for (const source of [
      keys.policyKey,
      keys.previousActivePolicy,
      keys.previousV11Policy,
      keys.previousPolicy(10),
    ]) {
      const active = source === keys.policyKey
      const previous = active ? record : legacyVersion(source === keys.previousV11Policy ? 11 : 10)
      Object.assign(previous.global, { SHIP01: combined, SHIP01_EXACT: separate })
      const raw = JSON.stringify(previous)
      const f = fixture([[source, raw]])
      assert.deepEqual(policy.read(f.config, '77'), { ...expected.global, ...account77 })
      assert.equal(
        policy.migrate(f.config),
        active && !(combined && separate) ? 'CURRENT' : 'MIGRATED'
      )
      assert.deepEqual(JSON.parse(f.values.get(keys.policyKey)), expected)
      if (!active) assert.equal(f.values.get(source), raw)
      const writes = f.writes.length
      assert.equal(policy.migrate(f.config), 'CURRENT')
      assert.equal(f.writes.length, writes)
      assert.deepEqual(policy.read(f.config, '88'), { ...expected.global, ...account88 })
    }
  }
}
const activeV10 = fixture([[keys.previousActivePolicy, JSON.stringify(legacyVersion(10))]])
assert.equal(policy.migrate(activeV10.config), 'MIGRATED')
assert.deepEqual(JSON.parse(activeV10.values.get(keys.policyKey)), canonical)
assert.equal(activeV10.values.get(keys.previousActivePolicy), JSON.stringify(legacyVersion(10)))

const oldV11 = legacyVersion(11)
oldV11.global.EXPED_REQUIREMENTS = true
oldV11.global.MODERATE_DAMAGE = true
oldV11.global.moraleThreshold = 20
const oldV11Raw = JSON.stringify(oldV11)
const activeV11 = fixture([
  [keys.previousV11Policy, oldV11Raw],
  [keys.previousActivePolicy, JSON.stringify(legacyVersion(10))],
])
assert.equal(policy.migrate(activeV11.config), 'MIGRATED')
assert.deepEqual(JSON.parse(activeV11.values.get(keys.policyKey)), {
  ...oldV11,
  global: {
    ...oldV11.global,
    EXPED_GREAT_SUCCESS: false,
    expeditionProvider: 'auto',
    greatSuccessThreshold: 95,
  },
})
assert.equal(activeV11.values.get(keys.previousV11Policy), oldV11Raw)
const invalidV11 = fixture([
  [keys.previousV11Policy, null],
  [keys.previousActivePolicy, JSON.stringify(legacyVersion(10))],
])
assert.equal(policy.migrate(invalidV11.config), 'INVALID')
assert.equal(policy.read(invalidV11.config, '77'), null)
assert.equal(invalidV11.writes.length, 0)
for (const v of [null, 0, 101, 95.5, '95'])
  assert.equal(policy.validate({ ...policy.defaults(), greatSuccessThreshold: v }), null)
assert.equal(policy.validate({ ...policy.defaults(), expeditionProvider: 'unknown' }), null)
const providerReader = load('./services/expedition-provider.cjs')
const gsRule = load('./rules/expedition-great-success.cjs')
const gsPolicy = { ...policy.defaults(), EXPED_GREAT_SUCCESS: true }
const absentProvider = providerReader.read(
  { plugins: [] },
  { deckId: 2, missionId: 1 },
  {},
  gsPolicy
)
assert.ok(absentProvider.reason)
assert.equal(
  gsRule.assess({ missionId: 1 }, { expeditionProvider: absentProvider }, gsPolicy).status,
  'UNKNOWN'
)
const estimator = {
  id: 'fleet-advisor',
  name: 'Fleet Advisor',
  target: 95,
  estimate: 95,
  normal: true,
  supplied: true,
}
assert.equal(
  gsRule.assess({ missionId: 1 }, { expeditionProvider: estimator }, gsPolicy).kind,
  'allow'
)
assert.equal(
  gsRule.assess({ missionId: 1 }, { expeditionProvider: { ...estimator, target: 96 } }, gsPolicy)
    .kind,
  'confirm'
)
assert.equal(
  gsRule.assess(
    { missionId: 1 },
    { expeditionProvider: { ...estimator, estimate: undefined } },
    gsPolicy
  ).status,
  'UNKNOWN'
)
assert.equal(gsRule.assess({ missionId: 33 }, {}, gsPolicy).kind, 'allow')

for (const key of [
  'EXPED_REQUIREMENTS',
  'MODERATE_DAMAGE',
  'MINOR_DAMAGE',
  'MORALE',
  'EMPTY_SHIP',
  'EMPTY_SLOTS',
])
  assert.equal(policy.read(activeV10.config, '77')[key], false)
const fresh = fixture()
assert.equal(policy.migrate(fresh.config), 'NONE')
assert.equal(fresh.writes.length, 0)
const oldKey = keys.previousActivePolicy,
  oldRaw = JSON.stringify(legacyVersion(10))
for (const malformed of ['broken', '{}']) {
  const f = fixture([
    [oldKey, malformed],
    [keys.previousPolicy(9), JSON.stringify(legacyVersion(9))],
  ])
  assert.equal(policy.migrate(f.config), 'INVALID')
  assert.equal(policy.read(f.config, '77'), null)
  assert.equal(f.writes.length, 0)
}
const invalidActiveV10 = fixture([
  [keys.previousActivePolicy, null],
  [keys.previousPolicy(10), oldRaw],
])
assert.equal(policy.migrate(invalidActiveV10.config), 'INVALID')
assert.equal(policy.read(invalidActiveV10.config, '77'), null)
assert.equal(invalidActiveV10.writes.length, 0)
const currentInvalid = fixture([
  [keys.policyKey, 'broken'],
  [oldKey, oldRaw],
])
assert.equal(policy.migrate(currentInvalid.config), 'CURRENT')
assert.equal(policy.read(currentInvalid.config, '77'), null)
assert.equal(currentInvalid.writes.length, 0)
const newer = structuredClone(canonical)
newer.global.shipLevelThreshold = 99
const current = fixture([
  [keys.policyKey, JSON.stringify(newer)],
  [oldKey, oldRaw],
])
assert.equal(policy.migrate(current.config), 'CURRENT')
assert.equal(policy.read(current.config, '77').shipLevelThreshold, 99)
assert.equal(current.writes.length, 0)
for (const fail of [
  () => {
    throw Error('unavailable')
  },
  () => {},
]) {
  const f = fixture([[oldKey, oldRaw]]),
    save = f.config.set
  f.config.set = fail
  assert.equal(policy.migrate(f.config), 'UNCONFIRMED')
  assert.equal(f.values.get(oldKey), oldRaw)
  assert.deepEqual(policy.read(f.config, '77').shipCopies, account77.shipCopies)
  f.config.set = save
  assert.equal(policy.migrate(f.config), 'MIGRATED')
}
for (const [key, old] of [
  [keys.enabledKey, keys.previousEnabled],
  [keys.hideLockedKey, keys.previousHideLocked],
]) {
  for (const value of [true, false]) {
    const f = fixture([[old, value]])
    assert.equal(keys.migratePreference(f.config, key, old), 'MIGRATED')
    assert.equal(keys.readPreference(f.config, key, old, !value), value)
    assert.equal(f.values.get(old), value)
    f.config.set(key, !value)
    assert.equal(keys.migratePreference(f.config, key, old), 'CURRENT')
    assert.equal(keys.readPreference(f.config, key, old, value), !value)
  }
  const malformed = fixture([[old, 'true']])
  assert.equal(keys.migratePreference(malformed.config, key, old), 'INVALID')
  assert.equal(malformed.writes.length, 0)
  const fail = fixture([[old, true]])
  fail.config.set = () => {
    throw Error('unavailable')
  }
  assert.equal(keys.migratePreference(fail.config, key, old), 'UNCONFIRMED')
  assert.equal(keys.readPreference(fail.config, key, old, false), true)
  assert.equal(fail.values.get(old), true)
}
// Present malformed current values are authoritative: never restore stale settings.
const invalidValues = [null, false, true, '', 0, 1, [], {}, 'null', 'false', '{}', 'broken']
for (const value of invalidValues) {
  for (const previous of [[], [[oldKey, oldRaw]]]) {
    const f = fixture([...previous, [keys.policyKey, value]])
    assert.equal(policy.migrate(f.config), 'CURRENT')
    assert.equal(policy.read(f.config, '77'), null)
    assert.equal(policy.read(f.config, '77', true), null)
    assert.equal(f.writes.length, 0)
    assert.deepEqual(f.values.get(keys.policyKey), value)
    const restarted = fixture([...f.values])
    assert.equal(policy.read(restarted.config, '77'), null)
    assert.equal(policy.migrate(restarted.config), 'CURRENT')
    assert.equal(restarted.writes.length, 0)
  }
}
for (const [key, old] of [
  [keys.enabledKey, keys.previousEnabled],
  [keys.hideLockedKey, keys.previousHideLocked],
]) {
  for (const value of invalidValues.filter((v) => typeof v !== 'boolean')) {
    for (const previous of [[], [[old, true]]]) {
      const f = fixture([...previous, [key, value]])
      assert.equal(keys.migratePreference(f.config, key, old), 'CURRENT')
      assert.equal(keys.readPreference(f.config, key, old, false), false)
      assert.deepEqual(f.values.get(key), value)
      assert.equal(f.writes.length, 0)
      const restarted = fixture([...f.values])
      assert.equal(keys.readPreference(restarted.config, key, old, false), false)
      assert.equal(keys.migratePreference(restarted.config, key, old), 'CURRENT')
      assert.equal(restarted.writes.length, 0)
    }
  }
  for (const fail of [
    () => {
      throw Error('unavailable')
    },
    () => {},
  ]) {
    const f = fixture([[old, true]])
    f.config.set = fail
    assert.equal(keys.migratePreference(f.config, key, old), 'UNCONFIRMED')
    assert.equal(f.values.has(key), false)
    assert.equal(f.values.get(old), true)
    const restarted = fixture([...f.values])
    assert.equal(keys.migratePreference(restarted.config, key, old), 'MIGRATED')
    assert.equal(keys.readPreference(restarted.config, key, old, false), true)
    assert.equal(restarted.values.get(old), true)
  }
}
const vm = require('node:vm'),
  interceptor = load('./bridge/request-interceptor.cjs')
for (const name of [
  'poi-plugin-request-verifier',
  'poi-plugin-rv-axios02',
  'poi-plugin-rv-axios01',
]) {
  const origin = 'https://example.invalid',
    page = { [Symbol.for(name)]: {} }
  const context = vm.createContext({
    window: page,
    location: { origin, pathname: '/kcs2/index.php' },
    Symbol,
  })
  const command = '(' + interceptor.toString() + ')("start","one","' + origin + '",{},null)'
  assert.equal(vm.runInContext(command, context), 'BUSY')
  assert.ok(Object.hasOwn(page, Symbol.for(name)))
}
// Exercise actual registration/cleanup with opaque IDs, no game traffic.
for (const mode of [
  'valid',
  'noUse',
  'noEject',
  'noEnumeration',
  'wrongId',
  'duplicateRegistration',
  'throwEnumeration',
]) {
  const origin = 'https://example.invalid',
    key = Symbol.for(pkg.name),
    active = new Map([[10, { fulfilled: () => {} }]])
  const manager = {
    use(fn) {
      if (mode !== 'noUse') active.set(932, { fulfilled: fn })
      if (mode === 'duplicateRegistration') active.set(933, { fulfilled: fn })
      return mode === 'wrongId' ? undefined : 932
    },
    eject(id) {
      if (mode !== 'noEject') active.delete(id)
    },
    forEach(fn) {
      if (mode === 'throwEnumeration') throw Error()
      for (const h of active.values()) fn(h)
    },
  }
  if (mode === 'noEnumeration') delete manager.forEach
  const page = { ...timers, axios: { Cancel: class {}, interceptors: { request: manager } } }
  const context = vm.createContext({
    window: page,
    location: { origin, pathname: '/kcs2/index.php' },
    Symbol,
    performance: { timeOrigin: 1000, now: () => 0 },
    setTimeout: noop,
    clearTimeout: noop,
  })
  const call = (cmd) =>
    vm.runInContext(
      '(' +
        interceptor.toString() +
        ')(' +
        JSON.stringify(cmd) +
        ',"one",' +
        JSON.stringify(origin) +
        ',{},null)',
      context
    )
  const result = call('start')
  if (mode === 'valid' || mode === 'noEject') {
    assert.equal(result, 'READY')
    assert.equal(call('start'), 'BUSY')
    assert.equal(call('health'), 'OK')
    const client = page.axios
    delete page.axios
    assert.equal(call('health'), 'FAULT')
    page.axios = { ...client }
    assert.equal(call('health'), 'FAULT')
    page.axios = client
    client.interceptors.request = { ...manager }
    assert.equal(call('health'), 'FAULT')
    client.interceptors.request = manager
    assert.equal(call('health'), 'OK')
    assert.equal(active.size, 2)
    assert.equal(call('stop'), mode === 'valid' ? 'STOPPED' : 'FAULT')
    assert.equal(active.has(932), mode === 'noEject')
    assert.equal(Object.hasOwn(page, key), mode === 'noEject')
  } else {
    assert.equal(
      result,
      ['noEnumeration', 'throwEnumeration'].includes(mode) ? 'NO_AXIOS' : 'FAULT'
    )
    assert.equal(Object.hasOwn(page, key), !['noEnumeration', 'throwEnumeration'].includes(mode))
  }
  assert.ok(active.has(10), 'Unrelated interceptor must remain')
}
// A previously removed interceptor ID must not eject an unrelated replacement,
// even when enumeration fails transiently or persistently.
for (const failures of [0, 1, Infinity]) {
  const origin = 'https://example.invalid',
    active = new Map(),
    key = Symbol.for(pkg.name),
    ejected = []
  let remaining = 0
  const manager = {
    use(fn) {
      active.set(7, { fulfilled: fn })
      return 7
    },
    eject(id) {
      ejected.push(id)
      active.delete(id)
    },
    forEach(fn) {
      if (remaining > 0) {
        remaining--
        throw Error()
      }
      for (const h of active.values()) fn(h)
    },
  }
  const page = { ...timers, axios: { Cancel: class {}, interceptors: { request: manager } } }
  const context = vm.createContext({
    window: page,
    location: { origin, pathname: '/kcs2/index.php' },
    Symbol,
    performance: { timeOrigin: 1000, now: () => 0 },
    setTimeout: noop,
    clearTimeout: noop,
  })
  const call = (cmd) =>
    vm.runInContext(
      '(' +
        interceptor.toString() +
        ')(' +
        JSON.stringify(cmd) +
        ',"one",' +
        JSON.stringify(origin) +
        ',{},null)',
      context
    )
  assert.equal(call('start'), 'READY')
  const unrelated = { fulfilled: () => {} }
  active.set(7, unrelated)
  assert.equal(call('health'), 'FAULT')
  remaining = failures
  assert.equal(call('stop'), failures ? 'FAULT' : 'STOPPED')
  assert.deepEqual(ejected, [])
  assert.equal(active.get(7), unrelated)
  assert.equal(Object.hasOwn(page, key), Boolean(failures))
  if (failures) assert.equal(call('start'), 'BUSY')
}
console.log(
  'Settings schemas V1–V11 to V12 migration, account separation, precedence, failure recovery, Boolean preferences and duplicate-interceptor guards passed'
)

{
  const displayModule = { exports: {} }
  vm.runInNewContext(require('node:fs').readFileSync('state/display.cjs', 'utf8'), {
    module: displayModule,
    require(name) {
      assert.equal(name, 'views/utils/selectors')
      return { extensionSelectorFactory: (key) => (root) => root.ext[key]._ }
    },
  })
  const { reducer, selectDisplay, publish } = displayModule.exports
  const slot = { _: reducer(undefined, { type: 'init' }) }
  const root = { ext: { [pkg.name]: slot } }
  let updates = 0
  const target = {
    getState: () => root,
    dispatch(action) {
      updates++
      slot._ = reducer(slot._, action)
      assert.equal(reducer(slot._, action), slot._)
      assert.equal(reducer(slot._, { type: 'unrelated' }), slot._)
      assert.equal(
        reducer(slot._, { ...action, payload: { ...action.payload, request: {}, account: 123 } }),
        slot._
      )
    },
  }
  const sample = { checked: true, language: 'en-US', display: 'Ready' }
  publish(target, sample)
  publish(target, { ...sample })
  assert.equal(updates, 1)
  publish(target, { ...sample, language: 'ja-JP' })
  assert.equal(updates, 2)
  assert.equal(selectDisplay(root).language, 'ja-JP')
  const project = load('./state/inventory.cjs').inventorySelector()
  const view = project(root)
  assert.equal(project({ ...root }), view)
  assert.notEqual(project({ ...root, info: { basic: {} } }), view)
}
console.log(
  'Display reducer, selector identity, language changes and inventory invalidation passed'
)
