'use strict'

const { indexedRows, projectShipFacts, gearFrom } = require('../engine/asset-projection.cjs')

// One memo per mounted editor. A new account invalidates the projection even
// when the inventory references have not yet been replaced by the host.
function inventorySelector() {
  let previous, value
  return (state) => {
    const info = state?.info,
      master = state?.const
    const inputs = [
      state?.fcd?.shipavatar?.marginMagics,
      info?.server?.ip,
      master?.$shipgraph,
      master?.$ships,
      master?.$equips,
      info?.ships,
      info?.equips,
      info?.basic,
    ]
    if (previous && inputs.every((ref, i) => ref === previous[i])) return value
    const [offsets, server, shipgraph, ships, gear, ownedShips, ownedGear] = inputs
    try {
      value = {
        offsets,
        server,
        shipgraph,
        ships,
        gear,
        ownedShips: projectShipFacts(indexedRows(ownedShips, 2048)),
        ownedGear: gearFrom(indexedRows(ownedGear, 8192)),
      }
    } catch {
      value = {}
    }
    previous = inputs
    return value
  }
}

module.exports = { inventorySelector }
