'use strict'

const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const path = require('node:path')
const load = createRequire(path.resolve('package.json'))

const pkg = load('./package.json')
// poi selects the panel by ID and resolves the tab header by package name.
const another = { id: 'poi-plugin-example', packageName: 'poi-plugin-example',
  name: 'Example', displayIcon: 'fa/compass' }
const selected = { ...pkg.poiPlugin, packageName: pkg.name,
  displayIcon: pkg.poiPlugin.icon }
const plugins = [another, selected]
const activePluginName = selected.id
const header = plugins.find(p => p.packageName === activePluginName) ?? plugins[0] ?? {}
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

const { contextOk } = load('./host-check.cjs')
const managed = path.resolve('plugins')
const extra = path.resolve('plugins-extra')
const host = { isMain: true, POI_VERSION: '12.0.1', PLUGIN_PATH: managed, PLUGIN_EXTRA_PATH: extra }
const renderer = { type: 'renderer', platform: 'win32', arch: 'x64', versions: { electron: '44.0.0' } }
const dir = path.join(managed, 'node_modules', pkg.name)
assert.equal(contextOk(host, renderer, dir), true)
assert.equal(contextOk(host, renderer, path.join(extra, 'node_modules', pkg.name)), false)
assert.equal(contextOk({ ...host, PLUGIN_PATH: undefined }, renderer, dir), false)
assert.equal(contextOk({ ...host, PLUGIN_PATH: 'plugins' }, renderer, dir), false)
assert.equal(contextOk(host, renderer, path.join(managed, 'node_modules', 'other-plugin')), false)
assert.equal(contextOk(host, { ...renderer, versions: { electron: '44.0.1' } }, dir), false)
assert.equal(contextOk({ ...host, isSafeMode: true }, renderer, dir), false)
assert.equal(contextOk(host, { ...renderer, platform: 'linux' }, dir), false)
assert.equal(contextOk(host, renderer, process.cwd()), false)

const { assess } = load('./sortie-supplies.cjs')
const ship = { id: 1, master: 10, fuel: 15, bull: 20 }
const state = {
  commit: 'MATCH', flag: 0,
  assets: {
    port: [ship],
    master: { ships: [{ id: 10, fuel: 15, ammo: 20 }] },
    fleet: { decks: [{ id: 1, mission: [0, 0], slots: [1, -1, -1, -1, -1, -1] }] }
  }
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
