'use strict'
// One in-memory record per game connection. Only the original, paired start
// establishes fleet identity. A new cell invalidates the previous result.
const dc = require('../rules/damage-control.cjs')
const { terminalMove } = require('../rules/terminal-moves.cjs')
const { scanTaiha } = require('../rules/taiha.cjs')
const { phaseHp, aligned, hp, same } = require('../engine/sortie-hp.cjs')
const { SHIP3, SHIPDECK, decode, coversDecks } = require('./runtime-delta.cjs')
const NEXT = '/kcsapi/api_req_map/next'
const day =
  /^\/kcsapi\/api_req_(?:sortie\/(?:battle|airbattle|ld_airbattle)|combined_battle\/(?:battle|battle_water|airbattle|ld_airbattle|ec_battle|each_battle|each_battle_water))$/
const night =
  /^\/kcsapi\/api_req_(?:battle_midnight\/battle|combined_battle\/(?:midnight_battle|ec_midnight_battle))$/
const opening = /^\/kcsapi\/api_req_(?:battle_midnight|combined_battle)\/sp_midnight$/
const resultPath = /^\/kcsapi\/api_req_(sortie|combined_battle)\/battleresult$/
const escapePath = /^\/kcsapi\/api_req_(sortie|combined_battle)\/goback_port$/
const statusFor = (targets) => [1, 2, 3, 4].map((id) => targets.includes(id))
function roster(stock, targets) {
  const decks = [],
    rows = [],
    seen = new Set()
  for (const id of targets) {
    const fleet = stock.info?.fleets?.[id - 1],
      slots = fleet?.api_ship
    if (
      fleet?.api_id !== id ||
      !Array.isArray(slots) ||
      ![6, 7].includes(slots.length) ||
      !hp(slots[0])
    )
      return null
    decks.push({ id, slots: [...slots] })
    for (const key of slots) {
      if (key === -1) {
        rows.push(null)
        continue
      }
      const r = stock.info?.ships?.[key]
      if (!hp(key) || seen.has(key) || r?.api_id !== key || !hp(r.api_ship_id) || !hp(r.api_maxhp))
        return null
      seen.add(key)
      rows.push({ id: key, master: r.api_ship_id, max: r.api_maxhp })
    }
  }
  for (const [i, d] of stock.info.fleets.entries()) {
    if (targets.includes(i + 1) || !d) continue
    if (targets.includes(d.api_id) || d.api_ship?.some((id) => seen.has(id))) return null
  }
  return { decks, rows }
}
function start(stock, action, assets) {
  const portFlag = stock.sortie?.combinedFlag,
    deck = action.deckId
  if (![0, 1, 2, 3].includes(portFlag) || ![1, 2, 3, 4].includes(deck) || (portFlag && deck === 2))
    return null
  // Fleets 1 and 2 can stay combined at home during a solo sortie.
  // Only a participating main fleet brings an escort into the HP and route checks.
  const flag = deck === 1 ? portFlag : 0
  const targets = flag ? [1, 2] : [deck],
    r = roster(stock, targets)
  if (!r) return null
  const health = r.rows.map((x) => (x ? stock.info.ships[x.id].api_nowhp : null))
  if (r.rows.some((x, i) => x && (!hp(health[i]) || health[i] > x.max))) return null
  return {
    area: action.areaId,
    map: action.mapId,
    id: String(action.areaId) + action.mapId,
    deck,
    portFlag,
    flag,
    targets,
    ...r,
    identity: JSON.stringify(r),
    health,
    observed: health,
    escaped: [],
    visit: 0,
    ...dc.inventory(r.rows, stock, assets),
  }
}
function bound(m, stock) {
  const s = stock.sortie
  return (
    !!m &&
    s?.sortieMapId === m.id &&
    s.combinedFlag === m.portFlag &&
    same(s.sortieStatus, statusFor(m.targets)) &&
    JSON.stringify(roster(stock, m.targets)) === m.identity
  )
}
function current(m, stock) {
  const s = stock.sortie
  return (
    bound(m, stock) &&
    m.node === s.currentNode &&
    same(s.spotHistory, m.history) &&
    same(s.escapedPos, m.escaped)
  )
}
function arrive(m, stock, body, first) {
  const s = stock.sortie
  if (
    !bound(m, stock) ||
    !hp(body?.api_no) ||
    s.currentNode !== body.api_no ||
    body.api_maparea_id !== m.area ||
    body.api_mapinfo_no !== m.map ||
    !same(s.spotHistory, [...(first ? [body.api_from_no ?? 0] : m.history), body.api_no]) ||
    !same(s.escapedPos, m.escaped)
  )
    return null
  // Resource and choice nodes have no battle of their own. They cannot
  // clear an earlier injury or repair a missing battle history.
  const transit = [2, 3, 6].includes(body.api_event_id)
  const carry = first || (m.complete && !m.unknown)
  return {
    ...m,
    node: body.api_no,
    history: [...s.spotHistory],
    visit: m.visit + 1,
    previousBattle: !first && m.finished && m.complete && m.phases > 0 && !m.unknown,
    pathVerified:
      first ||
      (m.pathVerified && m.route && carry && (m.choice === null || m.choice === body.api_no)),
    observedSlots: null,
    choice: null,
    phases: 0,
    time: null,
    finished: false,
    complete: transit && carry,
    unknown: !carry,
    escape: null,
    final: null,
    route: body.api_next === 1 && body.api_select_route == null,
    event: body.api_event_id,
  }
}
function model(result, m) {
  return aligned(result, m.rows) ? m.rows.map((r, i) => (r ? result.deckHp[i] : null)) : null
}
function request(m, d) {
  if (!m || ![SHIP3, SHIPDECK].includes(d.path)) return m
  const refresh = decode(d.path, d.body, true)
  if (!refresh) return null
  if (d.path === SHIPDECK && !same(refresh.deckIds, m.targets)) return null
  return { ...m, refresh }
}
function evidence(m, stock, d) {
  const { path, body: b } = d,
    s = stock.sortie,
    battle = stock.battle
  if (!bound(m, stock) || s.currentNode !== m.node || !same(s.spotHistory, m.history)) return null
  if (escapePath.test(path)) {
    const expected = m.escape
    if (
      !m.finished ||
      !expected ||
      !same(s._toEscapeIdx, []) ||
      !same(s.escapedPos, [...m.escaped, ...expected]) ||
      path.includes('combined_battle') !== (m.targets.length === 2) ||
      b === false
    )
      return null
    return { ...m, escaped: [...s.escapedPos], escape: null }
  }
  if (!current(m, stock)) return null
  if (day.test(path) || night.test(path) || opening.test(path)) {
    const stage = battle?._status,
      packets = stage?.battle?.packet
    const continuation = night.test(path)
    const ordered = !m.finished && (continuation ? m.phases === 1 && !m.night : m.phases === 0)
    const exact =
      ordered &&
      (b?.api_deck_id === m.deck || b?.api_deck_id === String(m.deck)) &&
      stage?.currentCell === m.node &&
      stage.map === m.area * 10 + m.map &&
      stage.deckId === m.deck - 1 &&
      Number.isSafeInteger(stage.time) &&
      (continuation ? stage.time === m.time : stage.time === d.time) &&
      Array.isArray(packets) &&
      packets.length === m.phases + 1 &&
      packets.at(-1)?.poi_path === path &&
      same(packets.at(-1).api_f_nowhps, b.api_f_nowhps) &&
      (m.targets.length === 1 ||
        same(packets.at(-1).api_f_nowhps_combined, b.api_f_nowhps_combined))
    const health = exact && phaseHp(b, m.rows, m.decks[0].slots.length, m.health)
    const confirmed = health && same(model(stage.result, m), health)
    return {
      ...m,
      observedSlots: null,
      health: health || null,
      phases: m.phases + 1,
      night: continuation || opening.test(path),
      time: stage?.time,
      complete: false,
      finished: false,
      unknown: m.unknown || !confirmed,
      escape: null,
      final: null,
    }
  }
  if (resultPath.test(path)) {
    const r = battle?.result,
      combined = m.targets.length === 2
    const ok =
      !m.finished &&
      m.phases > 0 &&
      hp(m.time) &&
      r?.valid === true &&
      r.map === m.area * 10 + m.map &&
      r.mapCell === m.node &&
      r.time === m.time &&
      r.combined === combined &&
      typeof b?.api_win_rank === 'string' &&
      b.api_win_rank.length > 0 &&
      r.rank === b.api_win_rank &&
      path.includes('combined_battle') === combined &&
      m.health &&
      same(model(r, m), m.health)
    let escape = null
    if (ok && !m.unknown && b.api_escape_flag === 1) {
      const e = b.api_escape,
        idx = e?.api_escape_idx,
        tow = e?.api_tow_idx
      const ids =
        Array.isArray(idx) &&
        idx.length === 1 &&
        hp(idx[0]) &&
        Array.isArray(tow) &&
        tow.length === 1 &&
        hp(tow[0])
          ? [idx[0] - 1, tow[0] - 1]
          : []
      if (
        combined &&
        m.decks.every((x) => x.slots.length === 6) &&
        ids.length === 2 &&
        new Set(ids).size === 2 &&
        ids[0] !== 0 &&
        ids[1] > 6 &&
        m.health[ids[0]] <= Math.floor(m.rows[ids[0]]?.max / 4) &&
        ids.every((i) => Number.isInteger(i) && m.rows[i] && !m.escaped.includes(i)) &&
        same(s._toEscapeIdx, ids)
      )
        escape = ids
    }
    return {
      ...m,
      finished: true,
      complete: !!ok,
      unknown: m.unknown || !ok,
      escape,
      final: ok ? { time: r.time, rank: r.rank } : null,
    }
  }
  if (path === SHIPDECK || path === SHIP3) {
    // Only a full post-result refresh of the participating owned IDs, seen
    // in both the reply and Poi's committed store, can replace a prediction.
    const ships = b?.api_ship_data,
      decks = b?.api_deck_data
    const selector = decode(path, d.postBody, false)
    if (!m.finished || !selector || !m.refresh || !Array.isArray(ships) || !Array.isArray(decks))
      return null
    if (path === SHIPDECK) {
      if (
        !same(selector.deckIds, m.refresh.deckIds) ||
        !same(selector.deckIds, m.targets) ||
        !coversDecks(selector.deckIds, decks, ships) ||
        (b.api_result != null && b.api_result !== 1)
      )
        return null
    } else if (
      selector.selected !== m.refresh.selected ||
      !m.rows.some((r) => r?.id === selector.selected)
    )
      return null
    const index = new Map(ships.map((r) => [r.api_id, r]))
    if (
      index.size !== ships.length ||
      !m.decks.every(
        (d) =>
          decks.filter((x) => x.api_id === d.id).length === 1 &&
          same(decks.find((x) => x.api_id === d.id).api_ship, d.slots)
      )
    )
      return null
    const health = m.rows.map((r) => (r ? index.get(r.id)?.api_nowhp : null))
    if (
      m.rows.some(
        (r, i) =>
          r &&
          (index.get(r.id)?.api_ship_id !== r.master ||
            index.get(r.id)?.api_maxhp !== r.max ||
            !hp(health[i]) ||
            health[i] > r.max ||
            stock.info.ships[r.id].api_nowhp !== health[i])
      )
    )
      return null
    const loadouts = dc.refresh(m, stock, index)
    // A combined refresh must cover both decks, including every expansion slot.
    if (path === SHIPDECK && m.targets.length === 2 && loadouts.observedSlots.size !== index.size)
      return null
    return {
      ...m,
      ...loadouts,
      health,
      observed: health,
      unknown: false,
      complete: true,
      final: null,
      escape: null,
      refresh: null,
    }
  }
  // Do not carry an assessment through an unmodeled game transition.
  return null
}
function inspect(m, stock, action, skipTerminal, damageControl) {
  if (!m || !current(m, stock)) return { unknown: true, severe: [] }
  const result = stock.battle?.result
  const stale =
    m.final &&
    (!result?.valid ||
      result.time !== m.final.time ||
      result.rank !== m.final.rank ||
      result.mapCell !== m.node ||
      result.map !== m.area * 10 + m.map ||
      result.combined !== (m.targets.length === 2) ||
      !same(model(result, m), m.health))
  const changed = m.rows.some((r, i) => r && stock.info.ships[r.id].api_nowhp !== m.observed[i])
  const visit = [m.id, m.visit, m.node, m.escaped]
  if (!m.health || changed || stale || (!m.finished && !m.complete))
    return { visit, unknown: true, severe: [] }
  const uncertain = !m.complete || m.unknown
  const terminal = terminalMove(m, action)
  if (terminal && skipTerminal === true) return { visit, unknown: false, severe: [], terminal }
  const escaped = new Set(m.escaped.map((i) => m.rows[i].id))
  const decks = m.decks.map((x) => ({
    ...x,
    slots: x.slots.map((id) => (escaped.has(id) ? -1 : id)),
  }))
  const ships = m.rows.flatMap((r, i) => (r ? [{ ...r, hp: m.health[i] }] : []))
  const projection = { decks, ships }
  const scan = scanTaiha(NEXT, projection, m.targets, {
    current: true,
    projection,
    combinedFlag: m.flag,
    sortieStatus: stock.sortie.sortieStatus,
    escortFlagshipId: m.decks[1]?.slots[0],
  })
  const unknown = uncertain || scan.uncertain.length > 0
  const protection = dc.statuses(m, stock, scan.severe)
  const severe = scan.severe.filter(
    (r) =>
      unknown ||
      damageControl !== true ||
      action.recovery !== 0 ||
      protection.get(r.id) !== 'equipped'
  )
  return { visit, ships, terminal, unknown, severe, protection: [...protection] }
}
function assess(m, stock, action, enabled, skipTerminal, damageControl) {
  const data = enabled
    ? inspect(m, stock, action, skipTerminal, damageControl)
    : { severe: [], unknown: false }
  const confirm = data.unknown || data.severe.length > 0
  return {
    data,
    verdict: {
      kind: confirm ? 'confirm' : 'allow',
      status: data.severe.length ? 'KNOWN_RISK' : data.unknown ? 'UNKNOWN' : 'NO_OBJECTION',
      terminal: !data.unknown && data.terminal,
      protection: new Map(data.protection),
      severe: data.severe,
      uncertain: data.unknown ? ['Post-battle HP or fleet unverified'] : [],
    },
  }
}
module.exports = { NEXT, start, arrive, request, evidence, assess, current }
