'use strict'

// Prepare a release snapshot from independently verified, permission-cleared node lists.
// No provider access, rate calculations, or changes to acquisition eligibility.
const fs = require('node:fs')
const path = require('node:path')
const baseline = require('../data/ui-display-data.json')
const refresh = require('../data/ui-display-data-refresh.json')
const { family } = require('../engine/ship-acquisition.cjs')

// 5-6 has two verified numbered nodes in the ordinary map topology.
const nodeKey = /^(?:[1-7]-[1-6]-[A-Z]{1,2}|5-6-A[12])$/

function prepareDropLocations(records) {
  if (!Array.isArray(records) || records.length > baseline.ships.length)
    throw Error('Expected a bounded list of ship drop updates')

  const result = structuredClone(baseline)
  const ships = new Map(result.ships.map((ship) => [ship.id, ship]))
  const seen = new Set()

  for (const record of records) {
    if (
      !record ||
      typeof record !== 'object' ||
      Object.keys(record).sort().join(',') !== 'category,dropMasterId,familyRoot,nodes'
    )
      throw Error('Expected only familyRoot, dropMasterId, category and nodes')
    const { familyRoot, dropMasterId, category, nodes } = record
    const ship = ships.get(familyRoot)
    if (!ship || family(dropMasterId)?.root !== familyRoot)
      throw Error('Drop master does not belong to the specified family')
    if (category !== 'ordinary') throw Error('Unknown drop category')
    if (
      !Array.isArray(nodes) ||
      nodes.length < 1 ||
      nodes.length > 5 ||
      new Set(nodes).size !== nodes.length ||
      !Array.from(nodes).every((node) => typeof node === 'string' && nodeKey.test(node))
    )
      throw Error('Expected one to five distinct map-node keys')

    if (seen.has(familyRoot)) throw Error('Duplicate family drop category')
    seen.add(familyRoot)
    const matches = ship.details.filter((detail) => detail.label === 'Map drop')
    if (matches.length !== 1) throw Error('No single existing drop category to replace')
    if (refresh.ship.some((entry) => entry.id === familyRoot && Object.hasOwn(entry, 'mapDrop')))
      throw Error('Resolve the existing drop overlay before replacing this category')

    // Keep the reviewed ordering. The preparation review, not this formatter,
    // establishes actual node membership, availability, ranking and source rights.
    matches[0].text = nodes.join(', ')
  }
  return result
}

if (require.main === module) {
  const [input, output, ...extra] = process.argv.slice(2)
  if (!input || !output || extra.length)
    throw Error('Usage: node tooling/drop-locations.cjs reviewed-nodes.json new-snapshot.json')
  if (fs.statSync(input).size > 256 * 1024) throw Error('Drop update input exceeds size limit')
  const snapshot = prepareDropLocations(JSON.parse(fs.readFileSync(input, 'utf8')))
  // Never overwrite the existing source or any existing file. Review the result
  // and deliberately adopt it as data/ui-display-data.json for the next release.
  fs.writeFileSync(path.resolve(output), JSON.stringify(snapshot) + '\n', { flag: 'wx' })
}

module.exports = { prepareDropLocations }
