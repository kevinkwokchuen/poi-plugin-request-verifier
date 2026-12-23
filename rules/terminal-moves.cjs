'use strict'
// Poi 12.0.1 FCD map 2026/07/28/02. Cell numbers identify an arrival
// edge, not a letter. Only paths from the original start to a reviewed
// terminal approach are listed. Each entry maps a cell to its predecessors.
const approaches = {
  '1-6': {
    1: [0],
    2: [0],
    3: [1],
    4: [3],
    5: [2],
    6: [4],
    7: [6, 15],
    8: [7],
    9: [7],
    10: [8],
    11: [9],
    12: [4],
    13: [12],
    15: [5],
    16: [10],
  },
  '2-2': { 3: [0], 2: [3] },
  '2-4': { 2: [0], 3: [2], 7: [2], 17: [3], 8: [7, 17], 9: [8], 5: [9] },
  '3-1': { 3: [0], 2: [3] },
  '3-2': { 1: [0], 3: [0], 13: [3] },
  // Only the unlock stage has C -> H. Require the server to have actually
  // sent the fleet from C (7/16/17) into H (18) with an onward move.
  '5-6': {
    1: [0],
    2: [0],
    3: [0],
    12: [1],
    4: [2, 12],
    13: [3],
    5: [4, 13],
    7: [2, 12],
    16: [4, 13],
    17: [5],
    18: [7, 16, 17],
  },
  '7-2': {
    1: [0],
    2: [0],
    3: [0],
    8: [1],
    9: [2, 8],
    4: [3, 9],
    10: [4],
    11: [4],
    16: [10],
    12: [11, 16],
  },
}
const routes = [
  ['1-6', [13], 'B', 17, 'harbour N'],
  ['1-6', [11, 16], 'D', 14, 'harbour N'],
  ['2-2', [2], 'B', 1, 'resource node A'],
  ['2-4', [5], 'E', 4, 'resource node D'],
  ['3-1', [2], 'B', 1, 'resource node A'],
  ['3-2', [1, 13], 'A', 2, 'resource node B'],
  ['5-6', [18], 'H', 19, 'harbour R'],
  ['7-2', [12], 'J', 13, 'resource node K'],
]
function terminalMove(m, action) {
  if (
    !m.finished ||
    !m.complete ||
    m.unknown ||
    !m.phases ||
    m.event !== 4 ||
    !m.route ||
    !m.pathVerified ||
    m.targets.length !== 1 ||
    m.flag !== 0 ||
    action.recovery !== 0 ||
    m.history.length !== m.visit + 1 ||
    m.history[0] !== 0 ||
    m.history.at(-1) !== m.node
  )
    return null
  const map = m.area + '-' + m.map
  // For 5-6 the approach also needs a completed encounter at C on this run.
  // A gauge cached at port, or H as the first observed node, cannot qualify.
  if (map === '5-6' && !m.previousBattle) return null
  const route = routes.find(([key, cells]) => key === map && cells.includes(m.node))
  if (!route || (action.cell !== null && action.cell !== route[3])) return null
  const prior = approaches[map]
  for (let i = 1; i < m.history.length; i++)
    if (!prior[m.history[i]]?.includes(m.history[i - 1])) return null
  return map + ' ' + route[2] + ' leads directly to ' + route[4] + '.'
}
module.exports = { terminalMove }
