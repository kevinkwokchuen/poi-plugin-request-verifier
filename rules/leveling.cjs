'use strict'
// Reviewed FCD arrival IDs and coordinates. The second start is Y; it is
// displayed but never inferred from an unqualified sortie history.
const maps = require('../data/leveling-maps.json')
const legacyBattles = { '7-1': 'BCDFGHK', '3-2': 'ACHJKL' }
// Retain old V13 keys for exact persisted-record compatibility only.
// Never use these keys to authorize a retreat mask.
const retiredRetreatKeys = ['1-5 E', '1-5 F', '4-5 B', '4-5 D', '4-5 F', '5-5 B']
function makeFormations(battles) {
  return Object.fromEntries(
    Object.entries(battles).map(([map, nodes]) => [
      map,
      Object.fromEntries([...nodes].map((node) => [node, []])),
    ])
  )
}
const legacyFormations = () => makeFormations(legacyBattles)
const freshFormations = () =>
  makeFormations(Object.fromEntries(Object.entries(maps).map(([map, g]) => [map, g.battles])))
const freshRetreats = () => Object.fromEntries(retiredRetreatKeys.map((k) => [k, false]))
function plan(s, p, retreat = false) {
  const active = s?.sortieStatus
  if (
    p?.enabled !== true ||
    ![0, 1, 2, 3].includes(s?.combinedFlag) ||
    !Array.isArray(active) ||
    active.length !== 4 ||
    ![...active].every((x) => typeof x === 'boolean') ||
    active.filter(Boolean).length !== 1
  )
    return null
  // A combined port allows a separate solo sortie only from Fleet 3 or 4.
  if (s.combinedFlag !== 0 && (active[0] || active[1])) return null
  const h = s.spotHistory,
    id = s.sortieMapId
  if (
    typeof id !== 'string' ||
    id.length !== 2 ||
    !Array.isArray(h) ||
    h.length < 2 ||
    h[0] !== 0 ||
    h.at(-1) !== s.currentNode ||
    !h.every(Number.isSafeInteger)
  )
    return null
  if (retreat && id === '52' && p.retreat52 && ['0,2,3', '0,1,16,3'].includes(h.join(',')))
    return { retreat: '5-2 C' }
  if (retreat && id === '75' && p.retreat75 && h.join(',') === '0,1') return { retreat: '7-5 A' }
  const map = id[0] + '-' + id[1],
    graph = maps[map]
  if (!graph) return null
  let node = 'X'
  for (const cell of h.slice(1)) {
    const edge = graph.routes[cell]
    if (!edge || edge[0] !== node) return null
    node = edge[1]
  }
  if (retreat) return null
  const allowed = graph.battles.includes(node) && p.formations?.[map]?.[node]
  return allowed?.length ? { map, node, allowed } : null
}
module.exports = { maps, legacyFormations, freshFormations, freshRetreats, plan }
