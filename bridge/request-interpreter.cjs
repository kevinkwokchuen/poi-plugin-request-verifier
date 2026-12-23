'use strict'
// Decode request fields without modifying the original request.
const START = 'SORTIE_START',
  ADVANCE = 'SORTIE_ADVANCE',
  EXP_ACTION = 'EXPEDITION_START',
  ITEM_ACTION = 'ITEM_USE',
  QUEST_ACTION = 'QUEST_CLAIM',
  IMP_ACTION = 'IMPROVEMENT',
  GEAR_ACTION = 'GEAR_DISPOSAL',
  SHIP_ACTION = 'SHIP_DISPOSAL',
  MOD_ACTION = 'MODERNIZATION'
// Shared structural decoding; the caller establishes its own credential boundary.
function decodeFields(action, p, tokenOk, serialOk) {
  // This function is also serialized into the existing game frame.
  const START = 'SORTIE_START',
    ADVANCE = 'SORTIE_ADVANCE',
    EXP_ACTION = 'EXPEDITION_START',
    ITEM_ACTION = 'ITEM_USE',
    QUEST_ACTION = 'QUEST_CLAIM',
    IMP_ACTION = 'IMPROVEMENT',
    GEAR_ACTION = 'GEAR_DISPOSAL',
    MOD_ACTION = 'MODERNIZATION'
  const positive = (n) => Number.isSafeInteger(n) && n > 0
  const integerText = (s) =>
    typeof s === 'string' && /^[1-9][0-9]{0,8}$/.test(s) && positive(Number(s))
  function csv(value) {
    if (typeof value !== 'string' || !value.length || value.length > 800) return null
    const cells = value.split(',')
    if (cells.length > 64 || cells.some((v) => !integerText(v))) return null
    const ids = cells.map(Number)
    return new Set(ids).size === ids.length ? Object.freeze(ids) : null
  }

  const invalid = (reason) => Object.freeze({ action, valid: false, reason })
  const common = ['api_token', 'api_verno']
  // KC3Kai orders the api_select_no prefix numerically. Preserve additional
  // numeric suffixes as unqualified variants without guessing their semantics.
  const extraChoices =
    action === QUEST_ACTION
      ? [
          ...new Set(
            [...p.keys()].filter(
              (k) => /^api_select_no[1-9]\d{0,7}$/.test(k) && k !== 'api_select_no2'
            )
          ),
        ]
      : []
  if (extraChoices.length > 10) return invalid('Too many reward selectors')
  const keys =
    action === ADVANCE
      ? [...common, 'api_recovery_type', 'api_cell_id']
      : action === START
      ? [...common, 'api_maparea_id', 'api_mapinfo_no', 'api_deck_id', 'api_serial_cid']
      : action === EXP_ACTION
      ? [...common, 'api_deck_id', 'api_mission_id', 'api_mission', 'api_serial_cid']
      : action === ITEM_ACTION
      ? [...common, 'api_useitem_id', 'api_exchange_type', 'api_force_flag']
      : action === QUEST_ACTION
      ? [...common, 'api_quest_id', 'api_select_no', 'api_select_no2', ...extraChoices]
      : action === IMP_ACTION
      ? [...common, 'api_id', 'api_slot_id', 'api_certain_flag']
      : action === GEAR_ACTION
      ? [...common, 'api_slotitem_ids']
      : action === MOD_ACTION
      ? [...common, 'api_id', 'api_id_items', 'api_slot_dest_flag', 'api_limited_feed_type']
      : [...common, 'api_ship_id', 'api_slot_dest_flag']
  if (
    [...p.keys()].some((k) => !keys.includes(k)) ||
    common.some((k) => p.getAll(k).length !== 1) ||
    p.get('api_verno') !== '1' ||
    !tokenOk(p.get('api_token'))
  )
    return invalid('Missing, duplicate or invalid request fields')
  if (action === ADVANCE) {
    const recovery = p.getAll('api_recovery_type'),
      cell = p.getAll('api_cell_id')
    if (
      recovery.length !== 1 ||
      !/^(0|[1-9][0-9]{0,8})$/.test(recovery[0]) ||
      cell.length > 1 ||
      (cell.length === 1 && !/^(0|[1-9][0-9]{0,8})$/.test(cell[0]))
    )
      return invalid('Malformed or duplicate advance choice')
    return Object.freeze({
      action,
      valid: true,
      recovery: Number(recovery[0]),
      cell: cell.length ? Number(cell[0]) : null,
    })
  }
  if (action === START) {
    if (
      keys.some((k) => p.getAll(k).length !== 1) ||
      !['api_maparea_id', 'api_mapinfo_no', 'api_deck_id'].every((k) => integerText(p.get(k))) ||
      !serialOk(p.get('api_serial_cid'))
    )
      return invalid('Missing, duplicate or invalid request fields')
    return Object.freeze({
      action,
      valid: true,
      deckId: Number(p.get('api_deck_id')),
      areaId: Number(p.get('api_maparea_id')),
      mapId: Number(p.get('api_mapinfo_no')),
    })
  }
  if (action === EXP_ACTION) {
    if (
      keys.some((k) => p.getAll(k).length !== 1) ||
      !integerText(p.get('api_deck_id')) ||
      !integerText(p.get('api_mission_id')) ||
      !/^(0|[1-9][0-9]{0,8})$/.test(p.get('api_mission')) ||
      !serialOk(p.get('api_serial_cid'))
    )
      return invalid('Malformed or duplicate expedition request fields')
    return Object.freeze({
      action,
      valid: true,
      deckId: Number(p.get('api_deck_id')),
      missionId: Number(p.get('api_mission_id')),
      missionField: p.get('api_mission'),
    })
  }
  if (action === ITEM_ACTION) {
    // The archived item-use client sends the exchange selector only for
    // a positive choice. Omission does not establish a preview or a cost.
    const exchange = p.getAll('api_exchange_type'),
      force = p.getAll('api_force_flag')
    if (
      p.getAll('api_useitem_id').length !== 1 ||
      !integerText(p.get('api_useitem_id')) ||
      force.length !== 1 ||
      !['0', '1'].includes(force[0]) ||
      exchange.length > 1 ||
      (exchange.length === 1 && !/^(0|[1-9][0-9]{0,8})$/.test(exchange[0]))
    )
      return invalid('Malformed or duplicate item, exchange or force field')
    return Object.freeze({
      action,
      valid: true,
      itemId: Number(p.get('api_useitem_id')),
      exchange: exchange[0] ?? null,
      force: force[0],
    })
  }
  if (action === QUEST_ACTION) {
    if (p.getAll('api_quest_id').length !== 1 || !integerText(p.get('api_quest_id')))
      return invalid('Malformed or duplicate quest ID')
    const choices = {}
    for (const field of ['api_select_no', 'api_select_no2', ...extraChoices]) {
      const values = p.getAll(field)
      if (values.length > 1 || (values.length === 1 && !integerText(values[0])))
        return invalid('Malformed or duplicate quest reward selector')
      if (values.length) choices[field] = Number(values[0])
    }
    return Object.freeze({
      action,
      valid: true,
      questId: Number(p.get('api_quest_id')),
      ...choices,
    })
  }
  if (action === IMP_ACTION) {
    if (
      keys.some((k) => p.getAll(k).length !== 1) ||
      !integerText(p.get('api_id')) ||
      !integerText(p.get('api_slot_id')) ||
      !['0', '1'].includes(p.get('api_certain_flag'))
    )
      return invalid('Malformed recipe, target or certain flag')
    return Object.freeze({
      action,
      valid: true,
      recipeId: Number(p.get('api_id')),
      targetId: Number(p.get('api_slot_id')),
      certain: p.get('api_certain_flag'),
    })
  }
  const field =
    action === GEAR_ACTION
      ? 'api_slotitem_ids'
      : action === MOD_ACTION
      ? 'api_id_items'
      : 'api_ship_id'
  if (p.getAll(field).length !== 1) return invalid('Missing or duplicate selected owned ID field')
  const ids = csv(p.get(field))
  if (!ids) return invalid('Invalid or duplicate owned instance IDs; no deduplication')
  if (action === GEAR_ACTION) return Object.freeze({ action, valid: true, ids })
  if (p.getAll('api_slot_dest_flag').length > 1) return invalid('Duplicate disposal flag')
  // Only powerup allows omission. Interpret it locally without writing to the request.
  const v = p.get('api_slot_dest_flag')
  if (v !== '0' && v !== '1' && !(v === null && action === MOD_ACTION))
    return invalid('Missing required or malformed equipment disposal flag')
  const discard = v === '1' ? 'DISCARD' : 'RETAIN'
  if (action === MOD_ACTION) {
    if (
      p.getAll('api_id').length !== 1 ||
      !integerText(p.get('api_id')) ||
      p.getAll('api_limited_feed_type').length > 1
    )
      return invalid('Invalid target or duplicate limited-feed field')
    const targetId = Number(p.get('api_id'))
    if (ids.includes(targetId)) return invalid('Target overlaps selected material IDs')
    const feed = p.get('api_limited_feed_type')
    if (feed !== null && !/^(0|[1-9][0-9]{0,8})$/.test(feed))
      return invalid('Malformed limited-feed field')
    return Object.freeze({ action, valid: true, ids, targetId, discard, feed })
  }
  return Object.freeze({ action, valid: true, ids, discard })
}
module.exports = Object.freeze({
  decodeFields,
  START,
  ADVANCE,
  GEAR_ACTION,
  SHIP_ACTION,
  MOD_ACTION,
  IMP_ACTION,
  QUEST_ACTION,
  ITEM_ACTION,
  EXP_ACTION,
})
