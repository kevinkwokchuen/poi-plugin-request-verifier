'use strict'
const { positive, equal } = require('./asset-projection.cjs')
const { ordinaryStart } = require('./projection.cjs')
const { START, EXP_ACTION } = require('../bridge/request-interpreter.cjs')
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
function activity(stock) {
  const decks = stock.info?.fleets,
    result = new Map()
  if (!Array.isArray(decks)) return null
  for (const d of decks) {
    if (!positive(d?.api_id) || !Array.isArray(d.api_ship)) return null
    const value = JSON.stringify([
      d.api_id,
      Array.isArray(d.api_mission) ? d.api_mission.slice(0, 3) : null,
    ])
    for (const id of d.api_ship.filter(positive)) {
      if (result.has(id)) return null
      result.set(id, value)
    }
  }
  return result
}
function capture(rows, stock) {
  const duties = activity(stock)
  if (!Array.isArray(rows) || !duties) return null
  const out = new Map()
  for (const r of rows) {
    if (!positive(r?.api_id) || out.has(r.api_id)) return null
    out.set(r.api_id, {
      master: r.api_ship_id,
      slots: Array.isArray(r.api_slot) ? [...r.api_slot] : null,
      slotnum: r.api_slotnum,
      ex: r.api_slot_ex,
      cond: int(r.api_cond, 0, 100) ? r.api_cond : null,
      fuel: r.api_fuel,
      bull: r.api_bull,
      duty: duties.get(r.api_id),
    })
  }
  return out
}
// A changed observation cannot become valid again simply by returning to an old value.
function retain(port, stock, charging = false) {
  if (!port) return null
  const duties = activity(stock)
  if (!duties) return null
  for (const [id, seen] of port) {
    const raw = stock.info?.ships?.[id]
    if (
      raw?.api_id !== id ||
      raw.api_ship_id !== seen.master ||
      raw.api_cond !== seen.cond ||
      duties.get(id) !== seen.duty ||
      (!charging && (raw.api_fuel !== seen.fuel || raw.api_bull !== seen.bull))
    )
      port.delete(id)
  }
  return port
}
function confirmCharge(port, stock) {
  // Caller has validated the exact paired supply delta against the committed
  // roster. Updating supplies never creates or renews a morale observation.
  for (const [id, seen] of port ?? []) {
    const raw = stock.info?.ships?.[id]
    if (raw) {
      seen.fuel = raw.api_fuel
      seen.bull = raw.api_bull
    }
  }
  return retain(port, stock)
}
function dispatchSelector(body) {
  const deck = body?.api_deck_id,
    mission = body?.api_mission_id,
    kind = body?.api_mission
  if (
    typeof deck !== 'string' ||
    !/^[1-4]$/.test(deck) ||
    typeof mission !== 'string' ||
    !/^[1-9]\d{0,2}$/.test(mission) ||
    typeof kind !== 'string' ||
    !/^(0|[1-9]\d{0,8})$/.test(kind) ||
    body.api_verno !== '1'
  )
    return null
  return { deck: Number(deck), mission: Number(mission), kind }
}
// A dispatch can affect its own roster's morale. Retire those observations
// immediately and retain other fleets only after the exact committed reply.
const DISPATCH_WINDOW = 30_000
function withinDispatch(pending, event) {
  const elapsed = performance.now() - pending.startedAt
  return (
    elapsed >= 0 &&
    elapsed <= DISPATCH_WINDOW &&
    (!event ||
      (int(event.time, pending.time, pending.time + DISPATCH_WINDOW) && event.method === 'POST'))
  )
}
function beginDispatch(port, projection, request) {
  const selector = dispatchSelector(request.body)
  const decks = projection?.decks,
    deck = decks?.find((d) => d.id === selector?.deck)
  if (
    !port ||
    !selector ||
    !deck ||
    deck.mission?.[0] !== 0 ||
    !int(request.time, 0, Number.MAX_SAFE_INTEGER)
  )
    return null
  for (const id of deck.slots) port.delete(id)
  return {
    selector,
    decks,
    time: request.time,
    startedAt: performance.now(),
    observedEnd: null,
    reply: null,
    deckRequest: null,
  }
}
// Stock Poi can commit the departure during a later member-deck response.
// Keep only a single, bounded, monotonically observed transition. An idle
// tuple after observing departure (or an unpaired late transition) is invalid.
function observeDispatch(pending, stock) {
  if (!withinDispatch(pending)) return false
  const after = stock.info?.fleets
  if (!Array.isArray(after) || after.length !== pending.decks.length) return false
  const { deck, mission } = pending.selector
  for (const [i, before] of pending.decks.entries()) {
    const raw = after[i]
    if (raw?.api_id !== before.id || !equal(raw.api_ship, before.slots)) return false
    const current = Array.isArray(raw.api_mission) ? raw.api_mission.slice(0, 3) : null
    if (before.id !== deck) {
      if (!equal(current, before.mission)) return false
    } else if (equal(current, before.mission)) {
      if (pending.observedEnd !== null) return false
    } else {
      const end = current?.[2]
      if (
        !positive(end) ||
        !equal(current, [1, mission, end]) ||
        (pending.observedEnd !== null && pending.observedEnd !== end) ||
        (pending.reply !== null && (pending.deckRequest === null || pending.reply.end !== end))
      )
        return false
      pending.observedEnd = end
    }
  }
  return true
}
function confirmDispatch(pending, response) {
  const end = response.body?.api_complatetime
  if (
    !pending ||
    !withinDispatch(pending, response) ||
    pending.reply !== null ||
    !equal(pending.selector, dispatchSelector(response.postBody)) ||
    !positive(end) ||
    (response.body.api_result !== undefined && response.body.api_result !== 1) ||
    (pending.observedEnd !== null && pending.observedEnd !== end)
  )
    return 'invalid'
  if (pending.observedEnd === end) return 'confirmed'
  pending.reply = { end, time: response.time }
  return 'waiting'
}
// No arbitrary request fields or credentials are retained. A member-deck
// list is a single paired read opened after the successful mission reply.
const deckList = (body) =>
  body?.api_verno === '1' &&
  Object.keys(body).every((key) => key === 'api_verno' || key === 'api_token')
function beginDispatchDeck(pending, request) {
  if (
    !withinDispatch(pending, request) ||
    !pending.reply ||
    pending.deckRequest !== null ||
    request.time < pending.reply.time ||
    !deckList(request.body)
  )
    return false
  pending.deckRequest = request.time
  return true
}
function confirmDispatchDeck(pending, response) {
  if (
    !withinDispatch(pending, response) ||
    pending.deckRequest === null ||
    response.time < pending.deckRequest ||
    !deckList(response.postBody) ||
    pending.observedEnd !== pending.reply?.end ||
    !Array.isArray(response.body) ||
    !response.body.length ||
    response.body.length > pending.decks.length ||
    new Set(response.body.map((row) => row?.api_id)).size !== response.body.length
  )
    return false
  const { deck, mission } = pending.selector
  return (
    response.body.some((row) => row?.api_id === deck) &&
    response.body.every((row) => {
      const before = pending.decks.find((d) => d.id === row?.api_id)
      return (
        before &&
        Array.isArray(row.api_mission) &&
        equal(row.api_ship, before.slots) &&
        equal(
          row.api_mission.slice(0, 3),
          before.id === deck ? [1, mission, pending.reply.end] : before.mission
        )
      )
    })
  )
}
function selected(action, state, stock, port, trackMorale, checkSlot = null) {
  const projection = state.projection
  if (state.commit !== 'MATCH' || !projection || !Array.isArray(state.assets?.port)) return null
  const start = action.action === START
  if (!start && !state.currentSupply) return null
  if (
    start &&
    (state.participation
      ? !state.participation.qualified
      : !(state.normalFleet || state.ordinaryPort) ||
        !ordinaryStart(projection, action.deckId, action.areaId, action.mapId))
  )
    return null
  const targets = start && state.participation ? state.participation.ids : [action.deckId]
  if (!targets?.length || new Set(targets).size !== targets.length) return null
  const ids = []
  for (const target of targets) {
    const matches = projection.decks.filter((d) => d.id === target)
    if (matches.length !== 1) return null
    const d = matches[0]
    if (
      !Array.isArray(d.slots) ||
      !positive(d.slots[0]) ||
      d.slots.some(
        (x, i) => (!positive(x) && x !== -1) || (positive(x) && i > 0 && d.slots[i - 1] === -1)
      )
    )
      return null
    for (const x of d.slots.filter(positive)) {
      if (ids.includes(x) || projection.decks.filter((d) => d.slots.includes(x)).length !== 1)
        return null
      ids.push(x)
    }
  }
  const portRows = state.assets.port
  const out = []
  for (const id of ids) {
    const rows = portRows.filter((s) => s.id === id)
    if (rows.length !== 1) return null
    const s = rows[0],
      raw = stock.info?.ships?.[id],
      m = stock.const?.$ships?.[s.master],
      seen = port?.get(id)
    const type = m?.api_id === s.master && int(m.api_stype, 1, 22) ? m.api_stype : null
    const cond =
      seen?.master === s.master &&
      raw?.api_id === id &&
      raw.api_ship_id === s.master &&
      seen.cond === raw.api_cond
        ? seen.cond
        : null
    // The host classifies CVE using intrinsic master ASW, not owned displayed ASW.
    // A missing master field is distinguishable from contradictory evidence.
    const intrinsicAsw =
      type === 7 && m.api_tais !== undefined
        ? int(m.api_tais?.[0], 0, 999)
          ? m.api_tais[0]
          : null
        : undefined
    const currentCond = Number.isSafeInteger(raw?.api_cond)
      ? raw.api_cond
      : raw?.api_cond === undefined
      ? 'absent'
      : raw?.api_cond === null
      ? 'null'
      : 'invalid'
    const recovered = action.action === EXP_ACTION && state.expeditionGear === 'RECOVERED'
    const gear = recovered ? state.expeditionRows : state.assets.gear
    const portOnly = start && !gear && !state.assets.gearEvidence && checkSlot
    let slotCheck = portOnly ? 'UNCONFIRMED' : null,
      occupancy = null,
      slots = null,
      ex = null,
      drums = null,
      drumBounds = { min: 0, max: 6 }
    if (
      int(s.slotnum, 1, 5) &&
      Array.isArray(s.slots) &&
      s.slots.length >= s.slotnum &&
      s.slots.slice(s.slotnum).every((x) => x === -1) &&
      s.slots.slice(0, s.slotnum).every((x) => positive(x) || x === -1) &&
      (positive(s.ex) || s.ex === 0 || s.ex === -1)
    ) {
      slots = s.slots.slice(0, s.slotnum)
      ex = s.ex
      const occupied = [...slots, ex].filter(positive)
      // Establish each instance separately. An unresolved attachment can be a
      // drum but cannot erase a distinct, conclusively identified drum.
      const qualified = (x) =>
        occupied.filter((v) => v === x).length === 1 &&
        portRows.filter((row) => row.slots?.includes(x) || row.ex === x).length === 1 &&
        (state.assets.gearEvidence ||
          recovered ||
          (action.action === EXP_ACTION &&
            ['REVALIDATED', 'PORT_MATCHED'].includes(state.expeditionGear))) &&
        Array.isArray(gear) &&
        gear.filter((g) => g.id === x).length === 1
      let min = 0,
        max = 0
      for (const x of occupied) {
        if (!qualified(x)) {
          max++
          continue
        }
        const g = gear.find((g) => g.id === x)
        const master = stock.const?.$equips?.[g.master]
        const type =
          master?.api_id === g.master && positive(master.api_type?.[2]) ? master.api_type[2] : null
        if (g.master === 75 && type === 30) {
          min++
          max++
          continue
        }
        if (type === null || g.master === 75 || type === 30) max++
      }
      drumBounds = { min, max }
      if (min === max) drums = min
      // An observed PORT can establish normal slot occupancy without
      // establishing item identity. Never promote this to inventory evidence.
      if (!occupied.every(qualified)) {
        if (
          start &&
          !state.assets.gearEvidence &&
          state.assets.fleetEvidence &&
          seen?.master === s.master &&
          raw?.api_id === s.id &&
          raw.api_ship_id === s.master &&
          seen.slotnum === s.slotnum &&
          raw.api_slotnum === s.slotnum &&
          seen.ex === ex &&
          raw.api_slot_ex === ex &&
          equal(seen.slots, s.slots) &&
          equal(raw.api_slot, s.slots) &&
          (Array.isArray(gear) || portOnly) &&
          occupied.every((x) => {
            const item = stock.info.equips?.[x]
            if (
              occupied.filter((v) => v === x).length !== 1 ||
              portRows.filter((row) => row.slots?.includes(x) || row.ex === x).length !== 1
            ) {
              if (portOnly) slotCheck = 'DUPLICATE'
              return false
            }
            if (portOnly) {
              slotCheck = checkSlot(x, id, item?.api_slotitem_id)
              return item?.api_id === x && slotCheck === 'PORT_ITEMS'
            }
            return (
              item?.api_id === x &&
              gear.filter((g) => g.id === x && g.master === item.api_slotitem_id).length === 1
            )
          })
        )
          occupancy = slots.map((x) => x !== -1)
        slots = null
        ex = null
      }
    }
    out.push({
      id,
      master: s.master,
      lv: s.lv,
      type,
      intrinsicAsw,
      cond,
      ...(trackMorale ? { currentCond } : {}),
      slots,
      ex,
      ...(occupancy ? { occupancy } : {}),
      ...(!slots && slotCheck ? { slotCheck } : {}),
      drums,
      ...(drums === null ? { drumBounds } : {}),
    })
  }
  return out
}
module.exports = {
  capture,
  retain,
  confirmCharge,
  beginDispatch,
  observeDispatch,
  confirmDispatch,
  beginDispatchDeck,
  confirmDispatchDeck,
  selected,
}
