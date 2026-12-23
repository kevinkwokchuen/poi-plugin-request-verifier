'use strict'
// Arrival IDs are the 1-based positions in the Poi FCD route list.
// The diagrams use a 600 x 300 schematic grid. X is the departure point.
const maps = {
  '7-1': {
    first: 'D',
    battles: 'BCDFGHK',
    routes: 'BA XB AC XD CE XF EG GH HI HJ HK BC DC DE FG',
    points: {
      X: [270, 252],
      A: [36, 126],
      B: [110, 218],
      C: [132, 52],
      D: [221, 146],
      E: [283, 57],
      F: [348, 170],
      G: [383, 59],
      H: [464, 135],
      I: [498, 251],
      J: [560, 181],
      K: [550, 49],
    },
  },
  '3-2': {
    first: 'C',
    battles: 'ACHJKL',
    routes: 'XA AB XC ED CE EF CG GH HI GJ JK FL CA GF HF',
    points: {
      X: [45, 138],
      A: [165, 138],
      B: [188, 44],
      C: [204, 254],
      D: [228, 94],
      E: [258, 173],
      F: [330, 101],
      G: [321, 224],
      H: [402, 176],
      I: [466, 130],
      J: [482, 236],
      K: [560, 247],
      L: [461, 50],
    },
  },
}
for (const item of Object.values(maps)) item.routes = ['', ...item.routes.split(' ')]
function freshFormations() {
  return Object.fromEntries(
    Object.entries(maps).map(([map, { battles }]) => [
      map,
      Object.fromEntries([...battles].map((node) => [node, []])),
    ])
  )
}
function plan(s, p) {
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
  if (id === '52' && p.retreat52 && ['0,2,3', '0,1,16,3'].includes(h.join(',')))
    return { retreat: '5-2 C' }
  if (id === '75' && p.retreat75 && h.join(',') === '0,1') return { retreat: '7-5 A' }
  const map = id[0] + '-' + id[1],
    graph = maps[map]
  if (!graph) return null
  let node = 'X'
  for (const cell of h.slice(1)) {
    const edge = graph.routes[cell]
    if (!edge || edge[0] !== node) return null
    node = edge[1]
  }
  const allowed = graph.battles.includes(node) && p.formations[map][node]
  return allowed?.length ? { map, node, allowed } : null
}
module.exports = { maps, freshFormations, plan }
