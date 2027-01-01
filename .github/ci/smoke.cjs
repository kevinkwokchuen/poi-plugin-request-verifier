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
  if (version < 12)
    for (const key of ['EXPED_GREAT_SUCCESS', 'expeditionProvider', 'greatSuccessThreshold'])
      delete g[key]
  delete g.leveling.retreatNodes
  g.leveling.formations = Object.fromEntries(
    ['7-1', '3-2'].map((map) => [map, g.leveling.formations[map]])
  )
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
assert.equal(keys.policyKey, 'plugin.poi-plugin-request-verifier.playerPolicyV13')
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
      keys.previousV12Policy,
      keys.previousPolicy(10),
    ]) {
      const active = source === keys.policyKey
      const previous = active
        ? record
        : legacyVersion(
            source === keys.previousV12Policy ? 12 : source === keys.previousV11Policy ? 11 : 10
          )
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
    leveling: canonical.global.leveling,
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
  'Settings schemas V1–V12 to V13 migration, account separation, precedence, failure recovery, Boolean preferences and duplicate-interceptor guards passed'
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

// Installed companions use poi's localized names. An unavailable saved
// choice is not rewritten, and an installed but disabled selection stays explicit.
{
  const provider = load('./services/expedition-provider.cjs')
  const ez = {
    packageName: 'poi-plugin-ezexped',
    name: 'Localized EZ',
    isInstalled: true,
    enabled: true,
  }
  const fa = {
    packageName: 'poi-plugin-fleet-advisor',
    name: 'Localized FA',
    isInstalled: false,
    enabled: true,
  }
  const stock = { plugins: [ez, fa] }
  assert.deepEqual(provider.installedProviders(stock), [{ id: 'ezexped', name: ez.name }])
  assert.equal(provider.preference(stock, 'fleet-advisor').id, 'ezexped')
  fa.isInstalled = true
  fa.enabled = false
  assert.deepEqual(provider.installedProviders(stock), [
    { id: 'ezexped', name: ez.name },
    { id: 'fleet-advisor', name: fa.name },
  ])
  assert.equal(provider.preference(stock, 'fleet-advisor').name, fa.name)
  assert.equal(provider.preference(stock, 'auto').id, 'ezexped')
  assert.equal(provider.preference({ plugins: [] }, 'auto').id, 'none')
  const rule = load('./rules/expedition-requirements.cjs')
  const readiness = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, type: 2, lv: 99, drums: 0 }))
  const check = (provider, missionId = 101) =>
    rule.assess({ missionId }, { readiness, expeditionProvider: provider })
  const result = {
    id: 'ezexped',
    name: ez.name,
    normal: true,
    statChecks: { FP: true, AA: true, ASW: true },
  }
  assert.equal(check(result).kind, 'allow')
  assert.equal(check({ ...result, id: 'fleet-advisor' }).kind, 'allow')
  assert.equal(check(result, 37).kind, 'confirm')
  for (const value of [
    undefined,
    { ...result, reason: 'provider' },
    { ...result, id: 'unknown-provider' },
    { ...result, normal: false },
    { ...result, statChecks: { FP: true, AA: true } },
  ])
    assert.equal(check(value).kind, 'confirm')
}

// Strict D2 LOS applies independently of provider choice; missing evidence
// cannot become clearance and an exactly observed shortage remains a finding.
{
  const rule = load('./rules/expedition-requirements.cjs')
  const gs = load('./rules/expedition-great-success.cjs')
  const missionId = 132
  const data = load('./data/expedition-requirements.json')
  const row = data[missionId]
  assert.equal(row.strictLOS, true)
  assert.equal(row.stats.LOS, 70)
  const readiness = [20, 13, 13, 13, 2].map((type, i) => ({ id: i + 1, type, lv: 99, drums: 0 }))
  const ez = {
    id: 'ezexped',
    normal: true,
    supplied: true,
    estimate: 100,
    target: 95,
    statChecks: { FP: true, AA: true, ASW: true },
  }
  const fa = { ...ez, id: 'fleet-advisor', statChecks: { ...ez.statChecks, LOS: true } }
  const check = (provider, los) =>
    rule.assess({ missionId }, { readiness, expeditionProvider: provider, expeditionLos: los })
  assert.equal(check(ez, { lower: 70, exact: true }).kind, 'allow')
  assert.equal(check(ez, { lower: 70, exact: false }).kind, 'allow')
  assert.equal(check(ez, { lower: 69, exact: true }).kind, 'confirm')
  assert.ok(
    check(ez, { lower: 69, exact: true }).issues.some(
      (i) => i.values.actual === 69 && i.values.required === 70
    )
  )
  assert.equal(check(ez, { lower: 69, exact: false }).kind, 'confirm')
  assert.equal(check(ez, null).kind, 'confirm')
  assert.equal(check(fa, null).kind, 'allow')
  assert.equal(check(fa, { lower: 69, exact: true }).kind, 'confirm')
  assert.equal(check(undefined, { lower: 70, exact: true }).kind, 'confirm')
  assert.equal(
    gs.assess(
      { missionId },
      { readiness, expeditionProvider: ez, expeditionLos: { lower: 69, exact: true } },
      { EXPED_REQUIREMENTS: false }
    ).kind,
    'confirm'
  )
  assert.equal(
    gs.assess(
      { missionId },
      { readiness, expeditionProvider: ez, expeditionLos: { lower: 70, exact: true } },
      { EXPED_REQUIREMENTS: false }
    ).kind,
    'allow'
  )
  const statMissions = Object.values(data).filter((r) => Object.keys(r.stats).length)
  assert.equal(statMissions.length, 21)
  assert.equal(
    statMissions.reduce((n, r) => n + Object.keys(r.stats).length, 0),
    76
  )
}

// Duration handoff is independent of renderer clock origin; malformed
// or duplicate acknowledgements and expired decisions still fail closed.
// Map data identifies candidate nodes. A formation prompt requires live evidence.
{
  const { maps, plan, freshFormations, freshRetreats } = load('./rules/leveling.cjs')
  const supported = ['1-5', '1-6', '3-2', '5-2', '5-3', '7-1', '7-4', '7-5']
  assert.deepEqual(Object.keys(maps), supported)
  assert.deepEqual(Object.keys(freshFormations()), supported)
  assert.deepEqual(Object.keys(load('./data/leveling-node-types.json')), supported)
  assert.deepEqual(
    pkg.files.filter((f) => /^assets[/]leveling[/][0-9]/.test(f)),
    supported.map((id) => `assets/leveling/${id}.png`)
  )
  assert.equal(
    Object.values(maps).reduce((n, g) => n + Object.keys(g.points).length, 0),
    123
  )
  assert.equal(
    Object.values(maps).reduce((n, g) => n + g.battles.length, 0),
    71
  )
  assert.equal(
    Object.values(maps).reduce((n, g) => n + g.routes.filter(Boolean).length, 0),
    151
  )
  const l = {
    enabled: true,
    retreat52: true,
    retreat75: true,
    formations: freshFormations(),
    retreatNodes: freshRetreats(),
  }
  for (const [map, g] of Object.entries(maps)) {
    for (const n of g.battles) l.formations[map][n] = [1]
    const queue = [['X', [0]]],
      seen = new Set(['X'])
    while (queue.length) {
      const [node, history] = queue.shift()
      if (node !== 'X') {
        const sortie = {
          sortieMapId: map.replace('-', ''),
          combinedFlag: 0,
          sortieStatus: [true, false, false, false],
          currentNode: history.at(-1),
          spotHistory: history,
        }
        const selected = plan(sortie, l)
        if (g.battles.includes(node)) assert.deepEqual(selected, { map, node, allowed: [1] })
        else assert.equal(selected, null)
        assert.equal(plan({ ...sortie, combinedFlag: 1 }, l), null)
      }
      g.routes.forEach((edge, id) => {
        if (edge?.[0] === node && !seen.has(edge[1])) {
          seen.add(edge[1])
          queue.push([edge[1], [...history, id]])
        }
      })
    }
  }
  const at = (map, history) => ({
    sortieMapId: map.replace('-', ''),
    combinedFlag: 0,
    sortieStatus: [true, false, false, false],
    currentNode: history.at(-1),
    spotHistory: history,
  })
  const coast = l.formations['1-6']
  assert.deepEqual(Object.keys(coast), [...'BCDEFIJKL'])
  const kinds = load('./data/leveling-node-types.json')['1-6']
  for (const n of 'CEI') assert.equal(kinds[n], 'Pure ASW')
  for (const n of 'DFL') assert.equal(kinds[n], 'Dual-air battle')
  for (const n of 'BJK') assert.equal(kinds[n], 'Surface')
  assert.equal(kinds.N, 'Harbor')
  for (const path of [
    [1, 3, 4, 12, 13, 17],
    [2, 5, 15, 7, 8, 10, 16, 14],
    [1, 3, 4, 6, 7, 9, 11, 14],
  ]) {
    const history = [0]
    for (const id of path) {
      history.push(id)
      const s = at('1-6', history)
      const node = maps['1-6'].routes[id][1]
      assert.deepEqual(
        plan(s, l),
        Object.hasOwn(coast, node) ? { map: '1-6', node, allowed: [1] } : null
      )
      assert.equal(plan(s, l, true), null)
    }
  }
  assert.equal(plan(at('1-6', [0, 3]), l), null)
  // A complete older profile can be read and edited. Partial or invalid
  // records must still fail validation, and removed maps must stay inert.
  const prior = policy.defaults()
  const old = prior.leveling
  old.enabled = true
  old.formations['3-2'].C = [5]
  const blankCoast = old.formations['1-6']
  delete old.formations['1-6']
  assert.deepEqual(policy.validate(prior).leveling.formations['1-6'], blankCoast)
  const retired = {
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
  for (const [map, nodes] of Object.entries(retired))
    old.formations[map] = Object.fromEntries([...nodes].map((node) => [node, [1]]))
  const upgraded = policy.validate(prior)
  assert.deepEqual(upgraded.leveling.formations['1-6'], blankCoast)
  assert.equal(plan(at('1-6', [0, 2]), upgraded.leveling), null)
  assert(!Object.hasOwn(old.formations, '1-6'))
  upgraded.leveling.formations['1-6'].E = [5]
  assert.deepEqual(policy.validate(upgraded), upgraded)
  delete upgraded.leveling.formations['1-6'].E
  assert.equal(policy.validate(upgraded), null)
  assert.deepEqual(plan(at('3-2', [0, 3]), old), { map: '3-2', node: 'C', allowed: [5] })
  assert.equal(plan(at('2-1', [0, 3]), old), null)
  old.formations['2-1'].C = [7]
  assert.equal(policy.validate(prior), null)
  delete old.formations['2-1']
  assert.equal(policy.validate(prior), null)
  const cases = [
    ['1-5 E', [0, 1, 4, 5]],
    ['1-5 F', [0, 1, 4, 6]],
    ['4-5 B', [0, 1, 2]],
    ['4-5 D', [0, 1, 4]],
    ['4-5 D', [0, 3, 21]],
    ['4-5 F', [0, 3, 6]],
    ['5-5 B', [0, 2]],
  ]
  for (const [key, history] of cases) {
    const s = at(key.slice(0, 3), history)
    assert.equal(plan(s, l, true), null)
    l.retreatNodes[key] = true
    // Retired options remain readable but are never authorized to mask retreat.
    assert.equal(plan(s, l, true), null)
    l.retreatNodes[key] = false
  }
  assert.deepEqual(plan(at('5-2', [0, 1, 16, 3]), l, true), { retreat: '5-2 C' })
  assert.deepEqual(plan(at('7-5', [0, 1]), l, true), { retreat: '7-5 A' })
  assert.equal(plan(at('5-2', [0, 3]), l, true), null)
  assert.equal(plan(at('6-5', [0, 19, 2]), l), null)
  const runtime = load('./services/runtime-state.cjs')
  for (const path of [
    '/kcsapi/api_req_hensei/preset_register',
    '/kcsapi/api_req_mission/return_instruction',
    '/kcsapi/api_req_member/set_flagship_position',
    '/kcsapi/api_req_air_corps/change_deployment_base',
    '/kcsapi/api_req_air_corps/set_plane',
  ]) {
    assert.equal(runtime.observedEndpoint(path), true)
    assert.equal(runtime.recognized(path), false)
    assert.equal(runtime.observedEndpoint(path + '_other'), false)
  }
  console.log('Map, path, opt-in retreat, and conservative endpoint checks passed')
}
// A matched port plus corroborated attachments can answer Empty Slots alone.
{
  const readiness = load('./engine/readiness-evidence.cjs')
  const fleet = load('./engine/projection.cjs')
  const asset = load('./engine/asset-projection.cjs')
  const { START } = load('./bridge/request-interpreter.cjs')
  const { rules } = load('./rules/readiness.cjs')
  const action = { action: START, deckId: 1, areaId: 7, mapId: 1 }
  for (const second of [102, -1]) {
    const ship = {
      api_id: 1,
      api_ship_id: 11,
      api_lv: 30,
      api_slotnum: 2,
      api_slot: [101, second, -1, -1, -1],
      api_slot_ex: 0,
      api_cond: 70,
      api_fuel: 30,
      api_bull: 30,
      api_nowhp: 38,
      api_maxhp: 40,
      api_locked: 0,
      api_locked_equip: 0,
    }
    const fleets = [{ api_id: 1, api_ship: [1, -1, -1, -1, -1, -1], api_mission: [0, 0, 0] }]
    const equips = {
      101: { api_id: 101, api_slotitem_id: 9 },
      102: { api_id: 102, api_slotitem_id: 9 },
    }
    const stock = { info: { ships: { 1: ship }, fleets, equips }, sortie: { combinedFlag: 0 } }
    const state = {
      commit: 'MATCH',
      ordinaryPort: true,
      projection: fleet.projectFleetFacts(fleets, [ship]),
      assets: {
        port: asset.projectShipFacts([ship]),
        fleetEvidence: { portTime: 1 },
        gear: null,
        gearEvidence: null,
      },
    }
    const captured = readiness.capture([ship], stock)
    const select = (check) => readiness.selected(action, state, stock, captured, true, check)
    const verify = (id, owner, master) =>
      [101, 102].includes(id) && owner === 1 && master === 9 ? 'PORT_ITEMS' : 'ITEM_CONFLICT'
    const assess = (id, rows) =>
      rules
        .find((rule) => rule.id === id)
        .assess(action, { readiness: rows }, { EMPTY_SHIP: false }).status
    const rows = select(verify)
    assert.deepEqual(rows[0].occupancy, [true, second !== -1])
    assert.equal(rows[0].slots, null)
    assert.equal(rows[0].ex, null)
    assert.equal(rows[0].drums, null)
    assert.equal(assess('EMPTY_SLOTS', rows), second === -1 ? 'KNOWN_RISK' : 'NO_OBJECTION')
    assert.equal(assess('EMPTY_SHIP', rows), 'UNKNOWN')
    assert.equal(assess('EMPTY_SLOTS', select(null)), 'UNKNOWN')
    equips[101].api_slotitem_id = 10
    assert.equal(assess('EMPTY_SLOTS', select(verify)), 'UNKNOWN')
    delete equips[101]
    assert.equal(assess('EMPTY_SLOTS', select(verify)), 'UNKNOWN')
    assert.equal(state.assets.gear, null)
  }
  console.log('Port slot occupancy, gaps, unavailable inventory and conflicting items passed')
}
// Air-base changes may preserve an existing observation, never create one.
{
  const air = load('./services/air-base-readiness.cjs')
  const readiness = load('./engine/readiness-evidence.cjs')
  const fleet = load('./engine/projection.cjs')
  const asset = load('./engine/asset-projection.cjs')
  const { createWarningEvidenceTrace } = load('./services/warning-evidence-diagnostic.cjs')
  for (const path of [air.MOVE, air.PLANE]) {
    const ship = {
      api_id: 1,
      api_ship_id: 11,
      api_cond: 70,
      api_nowhp: 38,
      api_maxhp: 40,
      api_fuel: 30,
      api_bull: 30,
    }
    const fleets = [{ api_id: 1, api_ship: [1, -1, -1, -1, -1, -1], api_mission: [0, 0, 0] }]
    const stock = { info: { ships: { 1: ship }, fleets }, sortie: { combinedFlag: 0 } }
    const prior = {
      commit: 'MATCH',
      projection: fleet.projectFleetFacts(fleets, [ship]),
      flag: 0,
      assets: { port: asset.projectShipFacts([ship]) },
    }
    const postBody = {
      api_area_id: '6',
      api_base_id: '1',
      api_item_id: '31',
      ...(path === air.MOVE ? { api_base_id_src: '2' } : { api_squadron_id: '2' }),
    }
    const request = { method: 'POST', path, time: 1, body: postBody }
    const body =
      path === air.MOVE
        ? { api_base_items: [{ api_rid: 1 }, { api_rid: 2 }] }
        : { api_plane_info: [{ api_squadron_id: 2 }] }
    const response = { ...request, body, postBody, time: 2 }
    assert.equal(air.begin(request, prior, null, 0), null)
    const hold = air.begin(request, prior, readiness.capture([ship], stock), 0)
    assert(air.unchanged(hold, stock, 2))
    assert(air.matches(hold, response))
    if (path === air.MOVE) {
      const matchesBases = (...rows) =>
        air.matches(hold, { ...response, body: { api_base_items: rows } })
      const src = { api_rid: 2 },
        dst = { api_rid: 1 }
      assert(matchesBases({ ...dst, api_area_id: 6 }, src))
      assert(!matchesBases({ ...src, api_area_id: 7 }, dst))
      assert(!matchesBases(dst, { ...src, api_area_id: 7 }))
      assert(!matchesBases(src, { ...dst, api_area_id: null }))
      assert(!matchesBases(src, src))
    }
    assert(!air.matches(hold, { ...response, body: { ...body, api_result: 0 } }))
    assert(!air.matches(hold, { ...response, body: {} }))
    assert(!air.matches(hold, { ...response, postBody: { ...postBody, api_base_id: '3' } }))
    assert(!air.matches(hold, { ...response, time: 30002 }))
    assert(!air.unchanged(hold, stock, 30001))
    ship.api_cond = 10
    assert(!air.unchanged(hold, stock, 3))
    assert(!hold.observations.has(1))
    const trace = createWarningEvidenceTrace(0)
    trace.record('request', path, false, 1)
    trace.record('response', path, true, 2)
    const code = path === air.MOVE ? 'AIR_MOVE' : 'AIR_PLANE'
    assert(
      trace.describe(null, false, 3).endsWith('recent=REQ_' + code + ',RES_' + code + '_MATCHED')
    )
  }
  console.log(
    'Paired air-base readiness, conflicting evidence, expiry and fixed diagnostic codes passed'
  )
}
// A real monitor transition, not a mock flag. HP uncertainty does not itself
// prove or disprove completion; result correlation and actual onward state do.
{
  const monitor = load('./services/sortie-monitor.cjs')
  const path = '/kcsapi/api_req_sortie/battle'
  function visit(extra = {}) {
    const ships = {
      1: {
        api_id: 1,
        api_ship_id: 11,
        api_nowhp: 40,
        api_maxhp: 40,
        api_slotnum: 2,
        api_slot: [100, -1],
        api_slot_ex: 101,
      },
    }
    const fleets = [{ api_id: 1, api_ship: [1, -1, -1, -1, -1, -1] }]
    const stock = {
      info: { ships, fleets },
      sortie: {
        sortieMapId: '75',
        combinedFlag: 0,
        sortieStatus: [true, false, false, false],
        currentNode: 1,
        spotHistory: [0, 1],
        escapedPos: [],
      },
    }
    let m = monitor.start(stock, { areaId: 7, mapId: 5, deckId: 1 })
    m = monitor.arrive(
      m,
      stock,
      { api_no: 1, api_maparea_id: 7, api_mapinfo_no: 5, api_event_id: 4, api_next: 1, ...extra },
      true
    )
    assert.ok(m)
    assert.equal(monitor.retreatReady(m, stock), false)
    const body = {
      api_deck_id: 1,
      api_f_nowhps: [40],
      api_f_maxhps: [40],
      api_formation: [1, 1, 1],
    }
    const result = { deckShipId: [1, -1, -1, -1, -1, -1], deckHp: [40, 0, 0, 0, 0, 0] }
    const phase = {
      time: 4,
      currentCell: 1,
      map: 75,
      deckId: 0,
      battle: { packet: [{ ...body, poi_path: path }] },
      result,
    }
    return { stock, m, body, result, phase }
  }
  function completed(
    extra = {},
    phaseOK = true,
    resultOK = true,
    changePhase = {},
    changeResult = {}
  ) {
    const { stock, m, body, result, phase } = visit(extra)
    stock.battle = { _status: { ...phase, ...changePhase } }
    const staged = monitor.evidence(m, stock, { path, body, time: 4 }, phaseOK)
    assert.equal(monitor.retreatReady(staged, stock), false)
    stock.battle = {
      result: {
        ...result,
        valid: true,
        time: 4,
        map: 75,
        mapCell: 1,
        rank: 'A',
        combined: false,
        ...changeResult,
      },
    }
    const ended = monitor.evidence(
      staged,
      stock,
      {
        path: '/kcsapi/api_req_sortie/battleresult',
        time: 5,
        body: { api_win_rank: 'A' },
      },
      resultOK
    )
    return { stock, m: { ...ended, resultVerified: resultOK } }
  }
  // No inventory exchange at departure. A confirmed repair item still counts
  // when another slot has no inventory entry.
  for (const extra of [false, true]) {
    for (const master of [42, 43]) {
      const { stock, m } = completed()
      const ship = stock.info.ships[1]
      ship.api_nowhp = 8
      const id = extra ? 101 : 100
      const item = { api_id: id, api_slotitem_id: master }
      stock.info.equips = { [id]: item }
      const path = '/kcsapi/api_get_member/ship_deck'
      const postBody = { api_verno: '1', api_deck_rid: '1' }
      const request = monitor.request(m, { path, body: { ...postBody, api_token: 'fixture' } })
      const body = structuredClone({ api_ship_data: [ship], api_deck_data: stock.info.fleets })
      const refreshed = monitor.evidence(request, stock, { path, body, postBody, time: 6 }, true)
      assert.ok(refreshed)
      function verdict(enabled = true, recovery = 0) {
        return monitor.assess(refreshed, stock, { recovery, cell: null }, true, false, enabled)
          .verdict
      }
      assert.equal(verdict().kind, 'allow')
      assert.equal(verdict(false).status, 'KNOWN_RISK')
      assert.equal(verdict(true, 1).status, 'KNOWN_RISK')
      item.api_slotitem_id = 1
      assert.equal(verdict().status, 'KNOWN_RISK')
      item.api_slotitem_id = master
      item.api_id = 999
      assert.equal(verdict().status, 'KNOWN_RISK')
      item.api_id = id
      const other = extra ? 100 : 101
      const independent = { api_id: other, api_slotitem_id: 43 }
      for (const shadow of [item, { ...item }, { ...item, api_slotitem_id: 1 }]) {
        stock.info.equips[999] = shadow
        assert.equal(verdict().status, 'KNOWN_RISK')
        stock.info.equips[other] = independent
        assert.equal(verdict().kind, 'allow')
        delete stock.info.equips[other]
      }
      stock.info.equips[999] = { api_id: 998 }
      assert.equal(verdict().kind, 'allow')
      delete stock.info.equips[999]
      // A conflicting participant can be absent from the matched subset.
      const dc = load('./rules/damage-control.cjs')
      const participant = { api_slotnum: 1, api_slot: [-1], api_slot_ex: 0 }
      const group = {
        ...refreshed,
        rows: [...refreshed.rows, { id: 2 }],
        slotCounts: new Map([...refreshed.slotCounts, [2, 1]]),
      }
      for (const slot of [{ api_slot: [id] }, { api_slot_ex: id }]) {
        const duplicate = { ...participant, ...slot }
        const index = new Map([
          [1, ship],
          [2, duplicate],
        ])
        const status = (reply) => dc.statuses(reply, stock, [{ id: 1 }]).get(1)
        stock.info.ships[2] = participant
        assert.equal(status(dc.refresh(group, stock, index)), 'unknown')
        stock.info.ships[2] = duplicate
        const prior = dc.refresh(group, stock, index)
        assert.equal(status(prior), 'unknown')
        stock.info.ships[2] = participant
        assert.equal(status(prior), 'unknown')
        stock.info.equips[other] = independent
        assert.equal(status(prior), 'equipped')
        delete stock.info.equips[other]
        index.set(2, participant)
        assert.equal(status(dc.refresh(group, stock, index)), 'equipped')
      }
      stock.info.ships[2] = { api_slot_ex: id }
      assert.equal(verdict().status, 'KNOWN_RISK')
      delete stock.info.ships[2]
      assert.equal(verdict().kind, 'allow')
      if (extra) ship.api_slot_ex = -1
      else ship.api_slot[0] = -1
      assert.equal(verdict().status, 'KNOWN_RISK')
    }
  }
  const good = completed()
  assert.equal(monitor.retreatReady(good.m, good.stock), true)
  for (const x of [
    completed({ api_next: 0 }),
    completed({ api_select_route: [2, 3] }),
    completed({ api_event_id: 6 }),
    completed({ api_event_id: 7, api_event_kind: 0 }),
    completed({}, false),
    completed({}, true, false),
    completed({}, true, true, { currentCell: 2 }),
    completed({}, true, true, {}, { time: 3 }),
    completed({}, true, true, {}, { valid: false }),
    completed({}, true, true, {}, { rank: 'S' }),
  ])
    assert.equal(monitor.retreatReady(x.m, x.stock), false)
  const unknown = monitor.request(good.m, { path: '/kcsapi/api_unknown/other' })
  assert.equal(monitor.retreatReady(unknown, good.stock), false)
  good.stock.battle.result.rank = 'S'
  assert.equal(monitor.retreatReady(good.m, good.stock), false)
  good.stock.battle.result.rank = 'A'
  good.stock.sortie.spotHistory = [0, 2, 1]
  assert.equal(monitor.retreatReady(good.m, good.stock), false)
  console.log('Retreat gate: paired phase/result, onward, transit, stale and failure cases passed')
}
// Verify activation-port evidence separately from full-list recovery.
// Exercise both charge orders relative to opening the expedition list.
{
  const { createFleet, PORT } = load('./services/fleet.cjs')
  const { GEAR } = load('./services/runtime-state.cjs')
  const { CHARGE } = load('./services/runtime-delta.cjs')
  const { EXP_ACTION } = load('./bridge/request-interpreter.cjs')
  const { createWarningEvidenceTrace } = load('./services/warning-evidence-diagnostic.cjs')
  for (const flow of [
    'no-charge',
    'before-list',
    'after-list',
    'cache-only',
    'activation',
    'activation-revert',
    'activation-before-change',
    'activation-before-missing',
    'activation-during-change',
    'activation-during-missing',
    'resume',
    'resume-cache',
    'resume-revert',
    'resume-expired',
    'resume-account',
    'resume-swap',
    'resume-pending',
    'changed',
    'reverted',
  ]) {
    const ships = {},
      equips = {},
      masters = {}
    const fleets = [1, 2].map((id) => ({
      api_id: id,
      api_ship: id === 1 ? [1, -1, -1, -1, -1, -1] : [2, 3, 4, 5, 6, 7],
      api_mission: [0, 0, 0],
    }))
    for (let id = 1; id <= 7; id++) {
      const key = 100 + id
      equips[key] = { api_id: key, api_slotitem_id: 75, api_level: 0, api_locked: 0, api_alv: 0 }
      masters[id] = {
        api_id: id,
        api_name: 'Test',
        api_stype: id === 2 ? 3 : 2,
        api_fuel_max: 20,
        api_bull_max: 20,
      }
      ships[id] = {
        api_id: id,
        api_ship_id: id,
        api_lv: 80,
        api_nowhp: 30,
        api_maxhp: 30,
        api_cond: 70,
        api_slotnum: 1,
        api_slot: [key, -1, -1, -1, -1],
        api_slot_ex: 0,
        api_locked: 0,
        api_locked_equip: 0,
        api_fuel: 20,
        api_bull: 20,
      }
    }
    if (flow.endsWith('-list')) ships[2].api_fuel = 10
    const basic = { api_member_id: '77' }
    const stock = {
      info: { basic, ships, equips, fleets },
      const: {
        $ships: masters,
        $equips: { 75: { api_id: 75, api_name: 'Drum', api_type: [9, 19, 30, 25, 0] } },
      },
      sortie: { combinedFlag: 0 },
    }
    let time = 0
    const fleet = createFleet({ getState: () => stock }, undefined, () => time)
    function exchange(path, body, fields = {}, update = () => {}) {
      const postBody = { api_verno: '1', ...fields }
      fleet.ingest('request', {
        method: 'POST',
        path,
        time: ++time,
        body: { ...postBody, api_token: 'synthetic' },
      })
      update()
      return fleet.ingest(
        'response',
        { method: 'POST', path, time: ++time, body, postBody },
        flow.startsWith('activation')
      )
    }
    function replaceAndRestore() {
      const replacement = { ...equips }
      if (flow.endsWith('-missing')) delete replacement[102]
      else replacement[102] = { ...equips[102], api_level: 2 }
      stock.info.equips = replacement
      fleet.observe()
      stock.info.equips = equips
      fleet.observe()
    }
    const port = () =>
      exchange(
        PORT,
        { api_basic: basic, api_ship: Object.values(ships), api_deck_port: fleets },
        {},
        flow.startsWith('activation-during-') ? replaceAndRestore : undefined
      )
    const charge = () =>
      exchange(
        CHARGE,
        { api_ship: [{ api_id: 2, api_fuel: 20, api_bull: 20 }] },
        { api_kind: '3', api_id_items: '2' },
        () => {
          ships[2].api_fuel = 20
          fleet.observe()
        }
      )
    if (flow.startsWith('activation-before-')) replaceAndRestore()
    assert(port())
    if (flow.startsWith('activation')) {
      assert.equal(fleet.checkpoint(), null)
      if (flow === 'activation-revert') {
        equips[102].api_level = 2
        fleet.observe()
        equips[102].api_level = 0
        fleet.observe()
      }
      exchange('/kcsapi/api_get_member/mission', [])
      const { state, verdict } = fleet.assess(
        { action: EXP_ACTION, deckId: 2, missionId: 37, valid: true },
        { ...policy.defaults(), EXPED_REQUIREMENTS: true, EXPED_GREAT_SUCCESS: false }
      )
      assert.equal(verdict.status, flow === 'activation' ? 'NO_OBJECTION' : 'UNKNOWN')
      assert.equal(state.expeditionGear, flow === 'activation' ? 'PORT_MATCHED' : 'STOCK_ONLY')
      assert.equal(state.assets.gearEvidence, null)
      assert.equal(fleet.inventory(GEAR)?.gearCopies, null)
      continue
    }
    if (!['cache-only', 'resume-cache'].includes(flow))
      assert(exchange(GEAR, Object.values(equips)))
    if (flow.startsWith('resume')) {
      time += 7200000
      if (flow === 'resume-pending')
        fleet.ingest('request', { method: 'POST', path: GEAR, time: ++time, body: {} })
      const saved = fleet.checkpoint()
      assert.equal(!!saved, !['resume-cache', 'resume-pending'].includes(flow))
      fleet.reset()
      if (saved) fleet.resume(saved)
      const assess = () =>
        fleet.assess(
          { action: EXP_ACTION, deckId: 2, missionId: 37, valid: true },
          { ...policy.defaults(), EXPED_REQUIREMENTS: true, EXPED_GREAT_SUCCESS: false }
        )
      assert.notEqual(assess().verdict.status, 'NO_OBJECTION')
      if (flow === 'resume-expired') time += 120001
      if (flow === 'resume-revert') {
        equips[102].api_level = 2
        fleet.observe()
        equips[102].api_level = 0
      }
      if (flow === 'resume-account') {
        basic.api_member_id = '88'
        fleet.observe()
        basic.api_member_id = '77'
        fleet.observe()
      }
      if (flow === 'resume-swap') {
        ships[2].api_slot[0] = 103
        ships[3].api_slot[0] = 102
      }
      assert(port())
      const { state, verdict } = assess()
      assert.equal(verdict.status, flow === 'resume' ? 'NO_OBJECTION' : 'UNKNOWN', flow)
      assert.equal(state.expeditionGear === 'RECOVERED', flow === 'resume')
      assert.equal(state.assets.gear, null)
      assert.equal(state.assets.gearEvidence, null)
      assert.equal(fleet.inventory(GEAR)?.gearCopies, null)
      continue
    }
    exchange(
      '/kcsapi/api_req_map/start',
      {},
      { api_deck_id: '1', api_maparea_id: '7', api_mapinfo_no: '1' }
    )
    exchange('/kcsapi/api_req_map/next', {}, { api_recovery_type: '0' })
    if (flow === 'reverted') {
      equips[102].api_level = 2
      fleet.observe()
      equips[102].api_level = 0
    }
    assert(port())
    if (flow === 'before-list') assert(charge())
    exchange('/kcsapi/api_get_member/mission', [])
    if (flow === 'after-list') assert(charge())
    if (flow === 'changed') equips[102].api_level = 1
    const { state, verdict } = fleet.assess(
      { action: EXP_ACTION, deckId: 2, missionId: 37, valid: true },
      { ...policy.defaults(), EXPED_REQUIREMENTS: true, EXPED_GREAT_SUCCESS: false }
    )
    const clear = ['no-charge', 'before-list', 'after-list'].includes(flow)
    assert.equal(verdict.status, clear ? 'NO_OBJECTION' : 'UNKNOWN', flow)
    assert.equal(state.assets.gearEvidence, null)
    assert.equal(fleet.inventory(GEAR)?.gearCopies, null)
    const trace = createWarningEvidenceTrace(0)
    const log = trace.describe(state, false, time)
    if (clear) assert.match(log, /expeditionGear=REVALIDATED/)
    if (flow.endsWith('-list'))
      assert.match(log, /chargeBefore=REVALIDATED chargeAfter=REVALIDATED/)
    else assert.match(log, /chargeBefore=NONE chargeAfter=NONE/)
    const invalid = {
      ...state,
      expeditionGear: 'PRIVATE',
      chargeGear: { before: 'PRIVATE', after: 'PRIVATE' },
      expeditionProvider: { reason: 'PRIVATE' },
    }
    assert(!trace.describe(invalid, false, time).includes('PRIVATE'))
  }
  console.log('Expedition drum evidence, resupply order, inventory isolation and redaction passed')
}
// Drive real fleet observations and the held sortie through the same MOVE cases.
function moveAssessment(action, mode) {
  const { createFleet, PORT } = load('./services/fleet.cjs')
  const { MOVE } = load('./services/air-base-readiness.cjs')
  const ship = {
    api_id: 1,
    api_ship_id: 11,
    api_cond: 70,
    api_lv: 30,
    api_nowhp: 40,
    api_maxhp: 40,
    api_fuel: 40,
    api_bull: 30,
    api_slot: [-1, -1, -1, -1, -1],
    api_slot_ex: 0,
    api_slotnum: 2,
    api_locked: 0,
    api_locked_equip: 0,
  }
  const basic = { api_member_id: '77' }
  const fleets = [1, 2].map((id) => ({
    api_id: id,
    api_ship: [id, -1, -1, -1, -1, -1],
    api_mission: [0, 0, 0],
  }))
  const ships = { 1: ship, 2: { ...ship, api_id: 2 } }
  if (mode === 'low-conflict' || mode === 'threshold-conflict') ships[2].api_cond = 25
  const stock = {
    info: { basic, fleets, ships, equips: {} },
    sortie: {
      combinedFlag: 0,
      sortieMapId: 0,
      currentNode: null,
      sortieStatus: [false, false, false, false],
    },
    const: {
      $ships: {
        11: { api_id: 11, api_name: 'A', api_fuel_max: 40, api_bull_max: 30, api_stype: 2 },
      },
      $equips: { 1: { api_id: 1, api_name: 'X' } },
    },
  }
  const fleet = createFleet({ getState: () => stock }, undefined, () => 10)
  const postBody = {
    api_area_id: '6',
    api_base_id: '1',
    api_base_id_src: mode === 'same-base' ? '1' : '2',
    api_item_id: '31',
  }
  const area = mode.endsWith('-conflict') ? 7 : 6
  const bases = [
    { api_rid: Number(postBody.api_base_id_src), api_area_id: area },
    { api_rid: 1, api_area_id: area },
  ]
  const exchange = (path, time, fields, body) => {
    const event = { method: 'POST', path, time }
    fleet.ingest('request', { ...event, body: fields })
    fleet.ingest('response', { ...event, body, postBody: fields })
  }
  exchange(
    PORT,
    1,
    {},
    {
      api_combined_flag: 0,
      api_basic: basic,
      api_ship: Object.values(ships),
      api_deck_port: fleets,
    }
  )
  exchange(MOVE, 2, postBody, { api_base_items: bases })
  return fleet.assess(action, {
    ...policy.defaults(),
    MORALE: true,
    moraleThreshold: mode === 'threshold-conflict' ? 20 : 30,
    SORTIE_SUPPLIES: false,
  }).verdict
}
async function warningDuration() {
  const { decodeFields } = load('./bridge/request-interpreter.cjs')
  const origin = 'https://example.invalid'
  for (const [route, action, data] of [
    [
      '/kcsapi/api_req_mission/start',
      'EXPEDITION_START',
      'api_deck_id=2&api_mission_id=101&api_mission=0&api_serial_cid=synthetic',
    ],
    ['/kcsapi/api_req_kousyou/destroyitem2', 'GEAR_DISPOSAL', 'api_slotitem_ids=123'],
    [
      '/kcsapi/api_req_map/start',
      'SORTIE_START',
      'api_maparea_id=2&api_mapinfo_no=1&api_deck_id=2&api_serial_cid=synthetic',
    ],
    ['/kcsapi/api_req_map/next', 'SORTIE_ADVANCE', 'api_recovery_type=0'],
    [
      '/kcsapi/api_req_kousyou/destroyship',
      'SHIP_DISPOSAL',
      'api_ship_id=123&api_slot_dest_flag=0',
    ],
    [
      '/kcsapi/api_req_kaisou/powerup',
      'MODERNIZATION',
      'api_id=1&api_id_items=2&api_slot_dest_flag=0',
    ],
    [
      '/kcsapi/api_req_kousyou/remodel_slot',
      'IMPROVEMENT',
      'api_id=5&api_slot_id=25&api_certain_flag=1',
    ],
    ['/kcsapi/api_req_quest/clearitemget', 'QUEST_CLAIM', 'api_quest_id=123'],
    [
      '/kcsapi/api_req_member/itemuse',
      'ITEM_USE',
      'api_useitem_id=98&api_exchange_type=0&api_force_flag=1',
    ],
  ]) {
    for (const [offset, remaining, mode] of [
      [-500, 0, 'no-warning'],
      [500, 0, 'no-warning'],
      [-500, 30000, 'allow'],
      [500, 29999, 'allow'],
      [0, 30000, 'duplicate'],
      [0, 30000, 'expiry'],
      [0, 30001, 'invalid'],
      [0, 0, 'invalid'],
      [0, -1, 'invalid'],
      [0, null, 'invalid'],
      [0, '30000', 'invalid'],
      ...(action === 'SORTIE_START'
        ? [
            [0, 30000, 'same-base'],
            [0, 30000, 'area-conflict'],
            [0, 30000, 'low-conflict'],
            [0, 30000, 'threshold-conflict'],
            [0, 30000, 'valid-area'],
          ]
        : []),
    ]) {
      let handler,
        elapsed = 0
      const manager = {
        use(fn) {
          handler = fn
          return 1
        },
        eject() {
          handler = null
        },
        forEach(fn) {
          if (handler) fn({ fulfilled: handler })
        },
      }
      const page = {
        ...timers,
        axios: { Cancel: class extends Error {}, interceptors: { request: manager } },
      }
      const context = vm.createContext({
        window: page,
        location: { origin, pathname: '/kcs2/index.php', href: origin + '/kcs2/index.php' },
        Symbol,
        URL,
        URLSearchParams,
        performance: { timeOrigin: 1000 + offset, now: () => elapsed },
        setTimeout: noop,
        clearTimeout: noop,
      })
      const call = (command, arg = null) =>
        vm.runInContext(
          '(' +
            interceptor.toString() +
            ')(' +
            [command, 'one', origin, { [route]: action }, arg].map(JSON.stringify).join(',') +
            ',' +
            decodeFields.toString() +
            ')',
          context
        )
      assert.equal(call('start'), 'READY')
      const config = {
        method: 'post',
        url: origin + route,
        data: 'api_token=synthetic&api_verno=1&' + data,
      }
      const pending = handler(config).then(
        (value) => ({ value }),
        (error) => ({ error })
      )
      const hold = JSON.parse(call('wait'))
      assert.equal(hold.type, 'hold')
      assert.equal(hold.fields.action, action)
      if (
        ['same-base', 'area-conflict', 'low-conflict', 'threshold-conflict', 'valid-area'].includes(
          mode
        )
      ) {
        const verdict = moveAssessment(hold.fields, mode)
        if (mode === 'valid-area') {
          assert.equal(verdict.kind, 'allow')
          assert.equal(call('allow', { id: hold.id }), 'allow')
          assert.equal((await pending).value, config)
        } else {
          assert.equal(verdict.kind, 'confirm', mode)
          assert.deepEqual(
            verdict.presentationNotices.map((n) => [n.ruleId, n.status]),
            [['MORALE', mode === 'low-conflict' ? 'KNOWN_RISK' : 'UNKNOWN']]
          )
          assert.equal(call('shown', { id: hold.id, remaining }), 'OK')
          assert.equal(call('cancel', { id: hold.id }), 'cancel')
          const result = await pending
          assert.ok(result.error)
          assert.equal(result.value, undefined)
        }
        assert.equal(call('stop'), 'STOPPED')
        console.log('Deployment-base move', mode, verdict.kind, 'passed')
        continue
      }
      if (mode === 'no-warning') {
        // A fully clear assessment is released directly without a shown event.
        assert.equal(call('allow', { id: hold.id }), 'allow')
        assert.equal((await pending).value, config)
        assert.equal(call('stop'), 'STOPPED')
        continue
      }
      assert.equal(call('shown', { id: hold.id, remaining }), mode === 'invalid' ? 'CHANGED' : 'OK')
      if (mode === 'duplicate') assert.equal(call('shown', { id: hold.id, remaining }), 'CHANGED')
      if (mode === 'expiry') {
        elapsed = remaining
        assert.equal(call('allow', { id: hold.id }), 'TIMEOUT')
      }
      if (mode === 'allow') {
        elapsed = remaining - 1
        assert.equal(call('allow', { id: hold.id }), 'allow')
      }
      const result = await pending
      if (mode === 'allow') assert.equal(result.value, config)
      else {
        assert.ok(result.error)
        const ended = JSON.parse(call('wait'))
        assert.equal(
          ended.reason,
          mode === 'expiry' ? 'CONFIRMATION_TIMEOUT' : 'INVALID_WARNING_STATE'
        )
      }
      assert.equal(call('stop'), 'STOPPED')
    }
  }
  console.log(
    'All nine request action families: 81 warning-duration and 18 clear handoff cases passed'
  )
}
// Diagnostic evidence trace is bounded, redacted, and based on the exact
// evidence type used for the assessment, not on the general ready indicator.
{
  const { createWarningEvidenceTrace } = load('./services/warning-evidence-diagnostic.cjs')
  const trace = createWarningEvidenceTrace(100)
  const PORT = '/kcsapi/api_port/port',
    GEAR = '/kcsapi/api_get_member/slot_item'
  trace.record('request', PORT, false, 101)
  trace.record('response', PORT, true, 102)
  const state = {
    commit: 'MATCH',
    mode: 'explicit',
    assets: { gear: [{ id: 123456789 }] },
    readiness: [{ id: 123456789, cond: 70, slots: null }],
  }
  const stockOnly = trace.describe(state, false, 103)
  assert.match(stockOnly, /startup=ACTIVE attachmentAge=UNDER_5S port=MATCHED portAge=UNDER_5S/)
  assert.match(
    stockOnly,
    /fleet=MATCHED fleetMode=EXPLICIT gear=STOCK_ONLY gearExchange=NOT_SEEN morale=VERIFIED slots=UNVERIFIED/
  )
  assert.match(stockOnly, /recent=REQ_PORT,RES_PORT_MATCHED/)
  assert.doesNotMatch(stockOnly, /123456789|cond|70|\/kcsapi/)
  trace.record('request', GEAR, false, 104)
  trace.record('response', GEAR, true, 105)
  const paired = trace.describe(
    {
      ...state,
      assets: { ...state.assets, gearEvidence: {} },
      readiness: [{ cond: 70, slots: [123456789] }],
    },
    false,
    106
  )
  assert.match(paired, /gear=PAIRED gearExchange=GEAR_MATCHED morale=VERIFIED slots=VERIFIED/)
  for (let i = 0; i < 15; i++)
    trace.record('request', '/kcsapi/api_secret/private?api_token=SECRET', false, 110 + i)
  const bounded = trace.describe(state, false, 160000)
  assert.equal(bounded.split('recent=')[1].split(',').length, 8)
  assert.match(bounded, /portAge=OLDER/)
  assert.doesNotMatch(bounded, /secret|SECRET|api_token|\/kcsapi/i)
  trace.reset(200000, 'NETWORK_ERROR')
  assert.match(
    trace.describe(null, false, 210000),
    /monitorAge=OLDER resetReason=NETWORK_ERROR resetAge=UNDER_30S startup=ACTIVE attachmentAge=OLDER/
  )
  const reattached = createWarningEvidenceTrace(201000, 100, {
    at: 200000,
    reason: 'FRAME_CHANGED',
  })
  assert.match(
    reattached.describe(null, false, 210000),
    /monitorAge=OLDER resetReason=FRAME_CHANGED resetAge=UNDER_30S startup=ACTIVE attachmentAge=UNDER_30S/
  )
  trace.reset(200000, 'PRIVATE_FIXTURE')
  assert.match(trace.describe(null, false, 200001), /resetReason=UNKNOWN/)
  assert.doesNotMatch(trace.describe(null, false, 200001), /PRIVATE_FIXTURE/)
  assert.match(trace.describe(null, true, 200001), /port=NOT_SEEN portAge=NONE fleet=NOT_ASSESSED/)
  assert.match(
    trace.describe(null, true, 200001),
    /gear=UNAVAILABLE gearExchange=NOT_SEEN morale=NOT_EVALUATED slots=NOT_EVALUATED recent=NONE/
  )
  console.log(
    'Warning evidence diagnostics: stock-only/paired, bounded history, reset and redaction passed'
  )
}
async function maskingClocks() {
  const { createMasking } = load('./services/masking.cjs')
  const vm = require('node:vm')
  const origin = 'https://' + load('./data/servers.json')[0]
  const noop = () => {}
  const events = { addEventListener: noop, removeEventListener: noop }
  for (const skew of [-900, 2700]) {
    const page = { ...events, document: { body: {} }, setTimeout: () => 1, clearTimeout: noop }
    const context = vm.createContext({
      window: page,
      location: { origin, pathname: '/kcs2/index.php' },
      performance: { timeOrigin: performance.timeOrigin + skew, now: () => performance.now() },
      setInterval: () => 1,
      clearInterval: noop,
    })
    const frame = {
      url: origin + '/kcs2/index.php',
      executeJavaScript: (code) => vm.runInContext(code, context),
    }
    const view = {
      ...events,
      isConnected: true,
      isReady: () => true,
      getURL: () => 'https://play.games.dmm.com/game/kancolle',
      getWebContents: () => ({ mainFrame: { framesInSubtree: [frame] } }),
      getBoundingClientRect: noop,
      getAttribute: noop,
      setAttribute: noop,
      hasAttribute: noop,
      removeAttribute: noop,
      classList: { add: noop, remove: noop },
    }
    const stock = { layout: { webview: { ref: view } }, info: { basic: { api_member_id: 77 } } }
    const ctrl = createMasking({
      win: { ...events, document: { querySelectorAll: () => [view] } },
      store: { getState: () => stock, subscribe: () => noop },
      available: () => true,
      read: () => ({ enabled: true }),
      onStatus: noop,
      translate: (x) => x,
    })
    const key = Symbol.for('poi-plugin-request-verifier.sortie-masking.v1')
    try {
      ctrl.sync()
      await new Promise((resolve) => setImmediate(resolve))
      assert.match(ctrl.status(), /monitoring/)
      const left = page[key].deadline - (performance.timeOrigin + performance.now() + skew)
      assert(left > 0 && left <= 1500)
    } finally {
      ctrl.close()
    }
    assert.equal(page[key], undefined)
  }
  console.log('Masking with independent clocks, bounded expiry and cleanup passed')
}
async function maskingUnload() {
  const masking = load('./settings/masking-settings.cjs')
  for (const boundary of [masking.intentKey, masking.key]) {
    const initial = { ...policy.defaults().leveling, enabled: false }
    const raw = JSON.stringify(initial)
    const { config, writes } = fixture([
      [masking.key, raw],
      [masking.intentKey, JSON.stringify({ phase: 'confirmed', raw })],
    ])
    const get = config.get
    config.get = (name, fallback) => {
      const value = get(name, fallback)
      if (name === boundary) masking.retire(config)
      return value
    }
    assert.equal(await masking.write(config, { ...initial, enabled: true }), false)
    assert.equal(writes.length, 0)
    assert.deepEqual(masking.read({ get }), initial)
  }
  for (const boundary of [1, 2, 3]) {
    const { config, writes } = fixture()
    const set = config.set
    config.set = (name, value) => {
      set(name, value)
      if (writes.length === boundary) masking.retire(config)
    }
    masking.migrate(config, '77')
    assert.equal(writes.length, boundary)
    assert.equal(masking.canRetry(config), false)
    masking.migrate(config, '77')
    if (boundary < 3) assert.equal(await masking.retry(config), true)
    assert.equal(masking.read(config).enabled, false)
  }
  for (const boundary of [1, 2, 3]) {
    const initial = { ...policy.defaults().leveling, enabled: false }
    const raw = JSON.stringify(initial)
    const { config, writes } = fixture([
      [masking.key, raw],
      [masking.intentKey, JSON.stringify({ phase: 'confirmed', raw })],
    ])
    const set = config.set
    config.set = (key, value) => {
      set(key, value)
      if (writes.length === boundary) masking.retire(config)
    }
    assert.equal(await masking.write(config, { ...initial, enabled: true }), false)
    assert.equal(writes.length, boundary)
    assert.equal(masking.canRetry(config), false)
    if (boundary < 3) {
      assert.equal(masking.read(config), null)
      masking.migrate(config, '77')
      assert.equal(await masking.retry(config), true)
      assert.deepEqual(masking.read(config), initial)
    }
  }
  console.log('Masking unload retires further writes and recovers pending choices Off')
}
// Drive the actual verifier listeners with a synthetic clock and deferred registration.
// Neither the game nor an installed provider is used by this lifecycle test.
async function resetAttribution() {
  const source = require('node:fs').readFileSync('services/verifier.cjs', 'utf8')
  const tick = () => new Promise((resolve) => setImmediate(resolve))
  for (const [event, expected, pending] of [
    [null, 'FRAME_CHANGED'],
    ['did-start-navigation', 'NAVIGATION'],
    ['render-process-gone', 'RENDERER_GONE'],
    ['destroyed', 'DESTROYED'],
    ['close', 'CLOSED'],
    ['game.start', 'GAME_START'],
    ['network.error', 'NETWORK_ERROR'],
    ['network.invalid.result', 'INVALID_RESULT'],
    ['game.start', 'GAME_START', true],
    ['network.error', 'NETWORK_ERROR', true],
    ['network.invalid.result', 'INVALID_RESULT', true],
  ]) {
    const page = new EventTarget(),
      view = new EventTarget()
    let time = 0,
      present = true,
      resumeCount = 0,
      register = null
    const frame = {
      executeJavaScript(code) {
        if (code.includes(')("start",')) return register || 'READY'
        if (code.includes(')("stop",')) return 'STOPPED'
        return new Promise(noop)
      },
    }
    const host = {
      contextOk: () => true,
      selectView: () => view,
      findFrame: () => (present ? { frame, origin: 'https://example.invalid' } : null),
    }
    const imports = {
      './host-check.cjs': host,
      './warning-evidence-diagnostic.cjs': load('./services/warning-evidence-diagnostic.cjs'),
      './fleet.cjs': {
        account: () => '77',
        createFleet: () => ({
          reset: noop,
          checkpoint: () => ({}),
          resume: () => resumeCount++,
          refitting: noop,
          sortieStatus: noop,
          ready: noop,
        }),
      },
      '../engine/criteria.cjs': { registry: [] },
      '../settings/player-settings.cjs': { read: () => ({}) },
      '../views/warning-overlay.cjs': { createOverlay: () => ({ clear: noop }) },
      '../bridge/request-interpreter.cjs': { decodeFields: noop },
      'views/create-store': { store: { getState: noop, subscribe: () => noop } },
      'node:path': path,
      'node:crypto': { randomUUID: () => 'fixture' },
    }
    const controller = vm.runInNewContext(source + '\nloaded=true; ({start,off,get:()=>current})', {
      exports: {},
      require: (key) => imports[key] || {},
      __dirname: '.',
      process: {},
      window: page,
      document: {},
      performance: { timeOrigin: 0, now: () => time },
      setTimeout: noop,
      clearTimeout: noop,
    })
    await controller.start()
    const state = controller.get()
    const trace = () => state.conn.warningEvidence.describe(null, false, time)
    assert.ok(state.conn.ready)
    assert.match(trace(), /resetReason=NONE resetAge=NONE/)
    time = 7200000
    present = false
    view.dispatchEvent(new Event('did-frame-finish-load'))
    await tick()
    assert.ok(!state.conn && state.handover)
    time += 35000
    let finish
    if (pending) {
      register = new Promise((resolve) => {
        finish = resolve
      })
      present = true
      view.dispatchEvent(new Event('dom-ready'))
      await tick()
      assert.ok(state.conn && !state.conn.ready && state.handover)
      time += 1000
    }
    if (event) {
      const target = event.includes('.') ? page : view
      target.dispatchEvent(Object.assign(new Event(event), { isMainFrame: true }))
      await tick()
      assert.equal(state.handover, null)
    }
    if (pending) finish('READY')
    else {
      present = true
      view.dispatchEvent(new Event('dom-ready'))
    }
    await tick()
    time += 1000
    assert.ok(state.conn.ready)
    assert.equal(resumeCount, event ? 0 : 1)
    assert.match(trace(), /monitorAge=OLDER.*attachmentAge=UNDER_5S/)
    assert.ok(
      trace().includes(
        'resetReason=' + expected + ' resetAge=' + (event ? 'UNDER_5S' : 'UNDER_2M')
      ),
      trace()
    )
    controller.off()
    await tick()
  }
  console.log(
    'Reset attribution: initial binding, uninterrupted gap, seven causes and pending registration passed'
  )
}

warningDuration()
  .then(resetAttribution)
  .then(maskingClocks)
  .then(maskingUnload)
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
