'use strict'

const assert = require('node:assert/strict')
const baseline = require('../data/ui-display-data.json')
const refresh = require('../data/ui-display-data-refresh.json')
const { prepareDropLocations } = require('./drop-locations.cjs')

// Structural fixtures only: the nodes and order here are not acquisition claims.
const ordinary = {
  familyRoot: 70,
  dropMasterId: 70,
  category: 'ordinary',
  nodes: ['7-1-ZZ', '1-1-ZZ', '5-6-ZZ', '4-5-ZZ', '3-2-ZZ'],
}
const secondOrdinary = { ...ordinary, familyRoot: 110, dropMasterId: 110, nodes: ['2-3-ZZ'] }
const lookup = (data, id, label) =>
  data.ships.find((ship) => ship.id === id).details.find((detail) => detail.label === label)

const before = JSON.stringify(baseline)
assert.deepEqual(prepareDropLocations([]), baseline)
const result = prepareDropLocations([ordinary, secondOrdinary])
assert.equal(lookup(result, 70, 'Map drop').text, ordinary.nodes.join(', '))
assert.equal(lookup(result, 110, 'Map drop').text, secondOrdinary.nodes.join(', '))
assert.notEqual(lookup(baseline, 70, 'Map drop').text, ordinary.nodes.join(', '))
assert.equal(JSON.stringify(baseline), before)
const expected = structuredClone(baseline)
lookup(expected, 70, 'Map drop').text = ordinary.nodes.join(', ')
lookup(expected, 110, 'Map drop').text = secondOrdinary.nodes.join(', ')
assert.deepEqual(result, expected)

// The actual display consumes the prepared lists without a new runtime path.
const dataPath = require.resolve('../data/ui-display-data.json')
const uiPath = require.resolve('../views/ui-display.cjs')
const localizedPath = require.resolve('../views/localized-hints.cjs')
const previousWindow = globalThis.window
try {
  require.cache[dataPath].exports = result
  const ui = require(uiPath)
  const details = ui.detailView(ui.shipHint(70).details)
  assert.equal(details.find((row) => row.label === 'Map drop').text, ordinary.nodes.join(', '))
  const dual = ui.detailView(ui.shipHint(110).details)
  assert(!dual.some((row) => row.label === 'Limited drop'))
  assert.equal(dual.find((row) => row.label === 'Map drop').text, '2-3-ZZ')
  const hints = require(localizedPath)
  for (const language of ['en-US', 'zh-CN', 'zh-TW', 'ja-JP', 'ko-KR']) {
    globalThis.window = { language }
    const localized = hints.details(ui.shipHint(110).details)
    const dictionary = require(`../i18n/${language}.json`)
    const row = localized.find((row) => row.label === 'Map drop')
    assert.equal(row.heading, dictionary['Map drop'])
    assert.equal(row.text, '2-3-ZZ')
    assert(!localized.some((row) => row.label === 'Limited drop'))
  }
} finally {
  require.cache[dataPath].exports = baseline
  delete require.cache[uiPath]
  delete require.cache[localizedPath]
  globalThis.window = previousWindow
}

const reject = [
  null,
  {},
  [null],
  [{ ...ordinary, rates: [10] }],
  [{ ...ordinary, familyRoot: '70' }],
  [{ ...ordinary, familyRoot: 99999 }],
  [{ ...ordinary, familyRoot: 73 }],
  [{ ...ordinary, dropMasterId: 110 }],
  [{ ...ordinary, dropMasterId: '70' }],
  [{ ...ordinary, category: 'event' }],
  [{ ...ordinary, category: 'limited' }],
  [{ ...secondOrdinary, category: 'limited' }],
  [{ ...ordinary, nodes: [] }],
  [{ ...ordinary, nodes: [...ordinary.nodes, '2-1-ZZ'] }],
  [{ ...ordinary, nodes: ['1-1-ZZ', '1-1-ZZ'] }],
  [{ ...ordinary, nodes: ['1-1-ZZ 15%'] }],
  [{ ...ordinary, nodes: ['1-1-ZZ, 2-1-ZZ'] }],
  [{ ...ordinary, nodes: ['E1-ZZ'] }],
  [{ ...ordinary, nodes: ['1-1-zz'] }],
  [{ ...ordinary, nodes: ['1-1-A1'] }],
  [{ ...ordinary, nodes: ['5-6-A3'] }],
  [{ ...ordinary, nodes: ['5-6-B1'] }],
  [{ ...ordinary, nodes: ['1-1-ZZ\n'] }],
  [{ ...ordinary, nodes: [null] }],
  [{ ...ordinary, nodes: '1-1-ZZ' }],
  [ordinary, ordinary],
  [ordinary, { ...ordinary, dropMasterId: 73 }],
]
for (const records of reject) assert.throws(() => prepareDropLocations(records))
refresh.ship.push({ id: 70, mapDrop: '1-1-ZZ' })
try {
  assert.throws(() => prepareDropLocations([ordinary]), /existing drop overlay/)
} finally {
  refresh.ship.pop()
}
assert.equal(JSON.stringify(baseline), before)
assert.equal(
  lookup(prepareDropLocations([{ ...ordinary, dropMasterId: 73 }]), 70, 'Map drop').text,
  ordinary.nodes.join(', ')
)
assert.equal(
  lookup(prepareDropLocations([{ ...ordinary, nodes: ['5-6-A2', '5-6-A1'] }]), 70, 'Map drop').text,
  '5-6-A2, 5-6-A1'
)
console.log(
  `Drop snapshot checks passed (${reject.length} rejection cases, display and preservation)`
)
