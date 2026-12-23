'use strict'
// The game sends the new loadout either directly or through a subsequent
// ship3. Acknowledgment alone cannot prove which slots are now occupied.
const { equal, positive, projectShipFacts } = require('./asset-projection.cjs')
const { attachments } = require('../rules/disposal-rules.cjs')
const root = '/kcsapi/api_req_kaisou/'
const paths = new Set(
  [
    'slotset',
    'slotset_ex',
    'unsetslot_all',
    'preset_slot_select',
    'remodeling',
    'slot_exchange_index',
    'slot_deprive',
  ].map((x) => root + x)
)
function decode(path, b, exact, pos, index) {
  const op = path.slice(root.length)
  const id = Number(b.api_id),
    item = Number(b.api_item_id)
  if (op === 'preset_slot_select') {
    if (
      !exact(['api_ship_id', 'api_preset_id', 'api_equip_mode']) ||
      !pos(b.api_ship_id) ||
      !index(b.api_preset_id) ||
      !['1', '2'].includes(b.api_equip_mode)
    )
      return null
    return {
      op,
      id: Number(b.api_ship_id),
      preset: Number(b.api_preset_id),
      mode: b.api_equip_mode,
    }
  }
  if (op === 'slot_deprive') {
    const fields = [
      'api_set_ship',
      'api_unset_ship',
      'api_set_slot_kind',
      'api_unset_slot_kind',
      'api_set_idx',
      'api_unset_idx',
    ]
    if (
      !exact(fields) ||
      !pos(b.api_set_ship) ||
      !pos(b.api_unset_ship) ||
      b.api_set_ship === b.api_unset_ship ||
      ![b.api_set_slot_kind, b.api_unset_slot_kind].every((k) => k === '0' || k === '1') ||
      !index(b.api_unset_idx) ||
      !(index(b.api_set_idx) || (b.api_set_idx === '-1' && b.api_set_slot_kind === '1'))
    )
      return null
    return {
      op,
      id: Number(b.api_set_ship),
      from: Number(b.api_unset_ship),
      src: b.api_unset_slot_kind === '1' ? -1 : Number(b.api_unset_idx),
      dst: b.api_set_slot_kind === '1' ? -1 : Number(b.api_set_idx),
    }
  }
  if (!pos(b.api_id)) return null
  if (op === 'slot_exchange_index') {
    if (
      !exact(['api_id', 'api_src_idx', 'api_dst_idx']) ||
      !index(b.api_src_idx) ||
      !index(b.api_dst_idx)
    )
      return null
    return { op, id, src: Number(b.api_src_idx), dst: Number(b.api_dst_idx) }
  }
  if (op === 'remodeling' || op === 'unsetslot_all') return exact(['api_id']) ? { op, id } : null
  if (!(pos(b.api_item_id) || b.api_item_id === '-1')) return null
  if (op === 'slotset_ex' && exact(['api_id', 'api_item_id'])) return { op, id, item }
  if (op === 'slotset' && exact(['api_id', 'api_item_id', 'api_slot_idx']) && index(b.api_slot_idx))
    return { op, id, item, slot: Number(b.api_slot_idx) }
  return null
}
const slot = (s, i) => (i === -1 ? s.ex : s.slots[i])
function validSlots(ships) {
  const seen = new Set()
  for (const s of ships) {
    const ids = attachments(s)
    if (!ids || ids.some((id) => seen.has(id))) return false
    for (const id of ids) seen.add(id)
  }
  return true
}
function validChange(before, after, op) {
  if (!before || !after || !attachments(after) || !positive(after.lv)) return false
  if (op === 'remodeling') return before.master !== after.master
  return equal(
    { ...before, slots: after.slots, ex: after.ex, lockedEquip: after.lockedEquip },
    after
  )
}
// Only these two operations supply full replacement rows directly to Poi.
function begin(req, body, port, fullShip) {
  const { id, op, from, src, dst } = req
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    (body.api_result !== undefined && body.api_result !== 1)
  )
    return null
  const old = port.ships.find((s) => s.id === id)
  if (!attachments(old)) return null
  if (op !== 'slot_deprive' && op !== 'slot_exchange_index') {
    if (
      !(
        'api_result' in body ||
        Object.keys(body).length === 0 ||
        Number.isSafeInteger(body.api_bauxite)
      )
    )
      return null
    if (op === 'slotset' && req.slot >= old.slotnum) return null
    return { ...port, refit: req }
  }
  const data = body.api_ship_data
  const rows = from ? [data?.api_set_ship, data?.api_unset_ship] : [data]
  if (!rows.every(fullShip) || rows[0].api_id !== id || (from && rows[1].api_id !== from))
    return null
  const facts = projectShipFacts(rows),
    hp = rows.map((s) => ({ id: s.api_id, hp: s.api_nowhp, max: s.api_maxhp }))
  if (
    !facts ||
    !hp.every((x) =>
      equal(
        x,
        port.projection.ships.find((s) => s.id === x.id)
      )
    )
  )
    return null
  const ships = port.ships.map((s) => facts.find((row) => row.id === s.id) ?? s)
  if (
    !validSlots(ships) ||
    !facts.every((s) =>
      validChange(
        port.ships.find((x) => x.id === s.id),
        s,
        op
      )
    )
  )
    return null
  const source = from ? port.ships.find((s) => s.id === from) : old
  if (!source || !attachments(source)) return null
  const item = slot(source, src),
    next = ships.find((s) => s.id === id)
  if (!positive(item) || slot(next, dst) !== item) return null
  if (!from && !equal(attachments(old).sort(), attachments(next).sort())) return null
  if (from) {
    const previous = new Set([...attachments(source), ...attachments(old)])
    if (facts.some((s) => attachments(s).some((id) => !previous.has(id)))) return null
  }
  return { ...port, ships }
}
function finish(before, after, selected) {
  const { id, op, item, slot: idx } = before.refit
  if (
    selected !== id ||
    !equal(before.projection.decks, after.projection.decks) ||
    !validSlots(after.ships)
  )
    return null
  const prior = before.ships.find((s) => s.id === id),
    next = after.ships.find((s) => s.id === id)
  if (!validChange(prior, next, op)) return null
  const others = (rows) => rows.filter((s) => s.id !== id)
  if (!equal(others(before.ships), others(after.ships))) return null
  const hp = after.projection.ships.find((s) => s.id === id)
  if (!positive(hp?.hp) || !positive(hp.max) || hp.hp > hp.max) return null
  if (op === 'remodeling') {
    if (!equal(others(before.projection.ships), others(after.projection.ships))) return null
  } else if (!equal(before.projection.ships, after.projection.ships)) return null
  if (op === 'slotset_ex' && (next.ex !== item || !equal(prior.slots, next.slots))) return null
  if (op === 'slotset') {
    const allowed = prior.slots.filter((v, i) => i !== idx && positive(v))
    if (positive(item)) allowed.push(item)
    if (next.ex !== prior.ex || !equal(next.slots.filter(positive).sort(), allowed.sort()))
      return null
  }
  if (op === 'slotset' && positive(item) && next.slots[idx] !== item) return null
  if (op === 'unsetslot_all' && next.slots.some(positive)) return null
  const { refit, ...result } = after
  return result
}
module.exports = Object.freeze({ paths, decode, begin, finish })
