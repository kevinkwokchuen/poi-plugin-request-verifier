'use strict'
// Damage evidence only. This module cannot allow, send or intercept a request.
const { positive } = require('../engine/projection.cjs')
const NEXT = '/kcsapi/api_req_map/next'

// The caller must bind the current sortie,
// its active decks and the owned flagship ID to the same post-battle projection.
// A PORT snapshot or a formation type by itself cannot provide this evidence.
function protectedEscort(path, projection, targets, sortie) {
  if (
    path !== NEXT ||
    sortie?.current !== true ||
    sortie.projection !== projection ||
    ![1, 2, 3].includes(sortie.combinedFlag)
  )
    return null
  const active = sortie.sortieStatus
  if (
    !Array.isArray(active) ||
    active.length !== 4 ||
    active[0] !== true ||
    active[1] !== true ||
    active[2] !== false ||
    active[3] !== false ||
    targets.length !== 2 ||
    !targets.includes(1) ||
    !targets.includes(2)
  )
    return null
  const { decks, ships } = projection
  const main = decks.filter((d) => d.id === 1),
    escort = decks.filter((d) => d.id === 2)
  if (
    main.length !== 1 ||
    escort.length !== 1 ||
    main[0].slots.length !== 6 ||
    escort[0].slots.length !== 6 ||
    !positive(main[0].slots[0])
  )
    return null
  const id = escort[0].slots[0] // Exact position, never the first non-empty ship.
  if (
    !positive(id) ||
    id !== sortie.escortFlagshipId ||
    decks.flatMap((d) => d.slots).filter((v) => v === id).length !== 1 ||
    ships.filter((s) => s.id === id).length !== 1
  )
    return null
  return id
}

// The shared scanner returns findings, never an advancement decision.
// Projection is the normalized owned roster for this action. Report slots are 1-based.
function scanTaiha(path, projection, targets, sortie) {
  const { decks, ships } = projection
  const members = [],
    counts = new Map(),
    severe = [],
    uncertain = []
  const protectedId = protectedEscort(path, projection, targets, sortie)
  if (
    path === NEXT &&
    protectedId === null &&
    (sortie?.current !== true || sortie.combinedFlag !== 0 || targets.length !== 1)
  )
    uncertain.push('Combined fleet participation or escort identity unconfirmed')
  for (const deckId of targets) {
    const match = decks.filter((d) => d.id === deckId)
    if (match.length !== 1) {
      uncertain.push('Participating deck unavailable')
      continue
    }
    const slots = match[0].slots
    if (!slots.some((id) => id !== -1)) uncertain.push('Empty participating deck')
    slots.forEach((id, i) => {
      if (id === -1) return
      members.push({ id, deckId, slot: i + 1 })
      counts.set(id, (counts.get(id) || 0) + 1)
    })
  }
  for (const { id, deckId, slot } of members) {
    if (!positive(id) || counts.get(id) !== 1) {
      uncertain.push('Invalid/duplicate occupied identity')
      continue
    }
    const matches = ships.filter((s) => s.id === id),
      s = matches[0]
    if (matches.length !== 1 || !positive(s.hp) || !positive(s.max) || s.hp > s.max) {
      uncertain.push('Unknown living HP for #' + id)
      continue
    }
    if (s.hp > Math.floor(s.max / 4)) continue
    if (id === protectedId && deckId === 2 && slot === 1) continue
    severe.push({ id, hp: s.hp, max: s.max, deckId, slot })
  }
  return { severe, uncertain }
}
module.exports = Object.freeze({ scanTaiha })
