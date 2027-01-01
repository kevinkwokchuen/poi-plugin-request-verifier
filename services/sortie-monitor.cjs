'use strict'
// One in-memory record per game connection. Only the original, paired start
// establishes fleet identity. A new cell invalidates the previous result.
const { issue } = require('../rules/readiness.cjs')
const dc = require('../rules/damage-control.cjs')
const { terminalMove } = require('../rules/terminal-moves.cjs')
const { scanTaiha } = require('../rules/taiha.cjs')
const { phaseHp, aligned, hp, same } = require('../engine/sortie-hp.cjs')
const { SHIP3, SHIPDECK, decode, coversDecks } = require('./runtime-delta.cjs')
const NEXT = '/kcsapi/api_req_map/next'
const AIR_BASE = '/kcsapi/api_req_map/start_air_base'
const REPAIR = '/kcsapi/api_req_map/anchorage_repair'
const radar = /^\/kcsapi\/api_req_(sortie|combined_battle)\/ld_shooting$/
const nightToDay = '/kcsapi/api_req_combined_battle/ec_night_to_day'
const enemyCombined = /^\/kcsapi\/api_req_combined_battle\/ec_/
const day =
  /^\/kcsapi\/api_req_(?:sortie\/(?:battle|airbattle|ld_airbattle)|combined_battle\/(?:battle|battle_water|airbattle|ld_airbattle|ec_battle|each_battle|each_battle_water))$/
const night =
  /^\/kcsapi\/api_req_(?:battle_midnight\/battle|combined_battle\/(?:midnight_battle|ec_midnight_battle))$/
const opening = /^\/kcsapi\/api_req_(?:battle_midnight|combined_battle)\/sp_midnight$/
const resultPath = /^\/kcsapi\/api_req_(sortie|combined_battle)\/battleresult$/
const isResult = (path) => resultPath.test(path)
const refreshPair = (a, b) => (isResult(a) && b === SHIPDECK) || (a === SHIPDECK && isResult(b))
const escapePath = /^\/kcsapi\/api_req_(sortie|combined_battle)\/goback_port$/
const recognized = (path) =>
  [NEXT, AIR_BASE, REPAIR, SHIP3, SHIPDECK, nightToDay].includes(path) ||
  day.test(path) ||
  night.test(path) ||
  opening.test(path) ||
  radar.test(path) ||
  resultPath.test(path) ||
  escapePath.test(path)
// An unknown request is not a reason to intercept it. Retain only the bound
// visit, invalidate the prediction and any damage-control or terminal waiver.
function uncertain(m) {
  return {
    ...m,
    unknown: true,
    unmodeled: true,
    complete: false,
    final: null,
    pathVerified: false,
    phaseBound: false,
    observedSlots: null,
    escape: null,
    pairDeck: false,
    earlyDeck: null,
    resultHealth: null,
    airBase: null,
  }
}
function rejectRefresh(m) {
  return (
    m && {
      ...uncertain(m),
      conflictingHP: m.rows.map((r, i) => {
        const a = m.conflictingHP?.[i],
          b = m.refreshDamage?.[i]
        return hp(a) && hp(b) ? Math.min(a, b) : hp(a) ? a : hp(b) ? b : null
      }),
      refreshDamage: null,
      refresh: null,
      overlap: false,
    }
  )
}
function airTargets(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const keys = Object.keys(body)
    .filter((k) => !['api_token', 'api_verno'].includes(k))
    .sort()
  if (keys.some((k) => !/^api_strike_point_[123]$/.test(k))) return null
  const fields = keys.map((k) => [k, body[k]])
  return fields.every(
    ([, v]) => typeof v === 'string' && /^[1-9][0-9]{0,2}(,[1-9][0-9]{0,2})?$/.test(v)
  )
    ? JSON.stringify(fields)
    : null
}
function acknowledged(b) {
  return (
    b &&
    typeof b === 'object' &&
    (Array.isArray(b)
      ? b.length === 0
      : Object.keys(b).every((k) => ['api_result', 'api_result_msg', 'api_data'].includes(k)) &&
        (b.api_result === undefined || b.api_result === 1) &&
        b.api_data == null)
  )
}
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
function start(stock, action) {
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
    // Slot capacity is fixed for this roster throughout the sortie.
    slotCounts: new Map(
      r.rows.filter(Boolean).map(({ id }) => [id, stock.info.ships[id].api_slotnum])
    ),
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
  const transit =
    [1, 2, 3, 6, 8, 9, 10].includes(body.api_event_id) ||
    (body.api_event_id === 7 && body.api_event_kind === 0)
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
    phaseBound: false,
    time: null,
    finished: false,
    complete: transit && carry,
    unknown: !carry,
    unmodeled: false,
    escape: null,
    final: null,
    resultMatched: false,
    retreatRank: null,
    resultHealth: null,
    verifiedHealth: null,
    refreshDamage: null,
    conflictingHP: null,
    resultVerified: false,
    overlap: false,
    earlyDeck: null,
    pairDeck: false,
    refresh: null,
    airBase: null,
    enemyCombined: false,
    radarPhase: false,
    route: body.api_next === 1 && body.api_select_route == null,
    event: body.api_event_id,
    eventKind: body.api_event_kind,
  }
}
function model(result, m) {
  return aligned(result, m.rows) ? m.rows.map((r, i) => (r ? result.deckHp[i] : null)) : null
}
function request(m, d) {
  if (!m) return m
  if (d.path === AIR_BASE) {
    const targets = airTargets(d.body)
    return !m.phases && !m.finished && m.visit === 1 && targets !== null && !m.airBase
      ? { ...m, airBase: targets }
      : uncertain(m)
  }
  if (![SHIP3, SHIPDECK].includes(d.path)) return recognized(d.path) ? m : uncertain(m)
  const refresh = decode(d.path, d.body, true)
  if (!refresh) return null
  if (d.path === SHIPDECK && !same(refresh.deckIds, m.targets)) return null
  return { ...m, refresh, refreshDamage: null, overlap: false, pairDeck: false }
}
// A matched ship2 reply can commit after a deck/detail request began.
// Retain only positive severe HP from valid matching owned rows, never a
// clearance from this partial observation. This is scoped to the bound visit.
function observeRefreshDamage(m, stock, body) {
  if (!m?.refresh || !current(m, stock) || !Array.isArray(body)) return m
  const index = new Map(body.map((r) => [r?.api_id, r]))
  if (index.size !== body.length) return m
  const damage = m.rows.map((r, i) => {
    const previous = m.refreshDamage?.[i] ?? null
    if (!r) return previous
    const row = index.get(r.id)
    const now = row?.api_nowhp
    if (
      row?.api_ship_id !== r.master ||
      row?.api_maxhp !== r.max ||
      !hp(now) ||
      now > Math.floor(r.max / 4) ||
      stock.info.ships[r.id]?.api_nowhp !== now
    )
      return previous
    return previous === null ? now : Math.min(previous, now)
  })
  return { ...m, refreshDamage: damage }
}
function conflictingReadHP(m, health) {
  const values = m.rows.map((r, i) => {
    const low = m.refreshDamage?.[i]
    return r && hp(low) && low < health[i] ? low : null
  })
  return values.some(hp) ? values : null
}
function evidence(m, stock, d, responseOK = false) {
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
  if (path === AIR_BASE) {
    const stable = m.rows.every((r, i) => !r || stock.info.ships[r.id]?.api_nowhp === m.observed[i])
    return m.airBase !== null &&
      m.airBase === airTargets(d.postBody) &&
      acknowledged(b) &&
      stable &&
      !m.phases &&
      !m.finished &&
      m.visit === 1
      ? { ...m, airBase: null }
      : uncertain(m)
  }
  if (path === REPAIR) {
    // The archived Poi ship reducer merges these rows. No healing is inferred
    // from a repair request, item use, or a partial/mismatched reply.
    const rows = b?.api_ship_data,
      repaired = b?.api_repair_ships
    if (
      m.event !== 10 ||
      m.phases ||
      m.finished ||
      !m.health ||
      m.unknown ||
      !Array.isArray(rows) ||
      !Array.isArray(repaired) ||
      !hp(b.api_used_ship)
    )
      return uncertain(m)
    const index = new Map(rows.map((r) => [r?.api_id, r]))
    const health = m.rows.map((r) => (r ? index.get(r.id)?.api_nowhp : null))
    const owned = m.rows.filter(Boolean)
    if (
      index.size !== rows.length ||
      index.size !== owned.length ||
      !repaired.length ||
      new Set(repaired).size !== repaired.length ||
      repaired.some((id) => !index.has(id)) ||
      m.rows.some(
        (r, i) =>
          r &&
          (index.get(r.id)?.api_ship_id !== r.master ||
            index.get(r.id)?.api_maxhp !== r.max ||
            !hp(health[i]) ||
            health[i] > r.max ||
            health[i] < m.health[i] ||
            (!repaired.includes(r.id) && health[i] !== m.health[i]) ||
            stock.info.ships[r.id]?.api_nowhp !== health[i])
      )
    )
      return uncertain(m)
    return { ...m, health, observed: health, complete: true, observedSlots: null, final: null }
  }
  if (radar.test(path)) {
    // Poi's archived simulator understands radar fire, but its Redux battle
    // phase reducer does not. Require a later full owned-ship response.
    const exact =
      !m.phases &&
      !m.finished &&
      (b?.api_deck_id === m.deck || b?.api_deck_id === String(m.deck)) &&
      path.includes('combined_battle') === (m.targets.length === 2) &&
      Array.isArray(b.api_f_nowhps) &&
      Array.isArray(b.api_f_maxhps)
    return exact
      ? { ...uncertain(m), radarPhase: true, phases: 1, night: false, time: d.time }
      : uncertain(m)
  }
  if (day.test(path) || night.test(path) || opening.test(path) || path === nightToDay) {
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
      phaseBound:
        responseOK &&
        (b?.api_result == null || b.api_result === 1) &&
        exact &&
        (!continuation || m.phaseBound === true),
      night: continuation || opening.test(path) || path === nightToDay,
      enemyCombined: m.enemyCombined || enemyCombined.test(path),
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
    const combinedResult = path.includes('combined_battle')
    const expectedResult = combined ? combinedResult : !combinedResult || m.enemyCombined
    const radarResult =
      m.radarPhase &&
      !m.finished &&
      m.phases === 1 &&
      expectedResult &&
      typeof b?.api_win_rank === 'string' &&
      /^[SABCDE]$/.test(b.api_win_rank)
    const matched =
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
      expectedResult
    const ok = matched && m.health && same(model(r, m), m.health)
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
      // Poi 12.0.1 records a missing tow slot as -2 in its sortie reducer.
      // Accept only the exact verified single retreat and that host sentinel.
      if (
        !combined &&
        Array.isArray(idx) &&
        idx.length === 1 &&
        hp(idx[0]) &&
        (tow == null || (Array.isArray(tow) && !tow.length)) &&
        idx[0] > 1 &&
        m.rows[idx[0] - 1] &&
        !m.escaped.includes(idx[0] - 1) &&
        m.health[idx[0] - 1] <= Math.floor(m.rows[idx[0] - 1].max / 4)
      ) {
        const one = [idx[0] - 1]
        if (same(s._toEscapeIdx, one)) escape = one
        else if (same(s._toEscapeIdx, [...one, -2])) escape = [...one, -2]
      }
    }
    const completed = {
      ...m,
      finished: true,
      resultMatched: matched || radarResult,
      retreatRank: matched && (b.api_result == null || b.api_result === 1) ? r.rank : null,
      resultHealth: ok ? m.health : null,
      verifiedHealth: ok ? m.health : m.verifiedHealth,
      complete: !!ok,
      unknown: m.unknown || !ok,
      escape,
      final: ok ? { time: r.time, rank: r.rank } : null,
    }
    if (!m.earlyDeck) return completed
    // The earlier deck reply was observed against the actual committed
    // roster. It cannot replace a contradictory or unverified battle HP.
    const paired = {
      ...completed,
      ...m.earlyDeck,
      earlyDeck: null,
      pairDeck: true,
      observedSlots: null,
    }
    return consistentPair(paired, stock)
      ? {
          ...paired,
          unknown: paired.radarPhase || !!paired.conflictingHP,
          unmodeled: paired.radarPhase || !!paired.conflictingHP,
        }
      : null
  }
  if (path === SHIPDECK || path === SHIP3) {
    // Only a full post-result refresh of the participating owned IDs, seen
    // in both the reply and Poi's committed store, can replace a prediction.
    const ships = b?.api_ship_data,
      decks = b?.api_deck_data
    const selector = decode(path, d.postBody, false)
    const early = m.overlap && path === SHIPDECK && !m.finished
    if (
      (!m.finished && !early) ||
      !selector ||
      !m.refresh ||
      !Array.isArray(ships) ||
      !Array.isArray(decks)
    )
      return null
    if (path === SHIPDECK) {
      if (
        !same(selector.deckIds, m.refresh.deckIds) ||
        selector.compact !== m.refresh.compact ||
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
    // A complete verified battle or earlier full refresh showing heavy damage
    // cannot be cleared by an unexplained healthier reply in the same visit.
    // Actual modeled repair is handled separately; unmodeled damage-control
    // activation has no confirmed battle HP to contradict.
    if (
      m.finished &&
      m.rows.some(
        (r, i) =>
          r &&
          m.verifiedHealth &&
          m.verifiedHealth[i] <= Math.floor(r.max / 4) &&
          health[i] > Math.floor(r.max / 4)
      )
    )
      return rejectRefresh(m)
    const loadouts = dc.refresh(m, stock, index)
    // A combined refresh must cover both decks, including every expansion slot.
    if (path === SHIPDECK && m.targets.length === 2 && loadouts.observedSlots.size !== index.size)
      return null
    const conflictingHP = conflictingReadHP(m, health)
    if (early)
      return {
        ...m,
        refresh: null,
        refreshDamage: null,
        earlyDeck: { health, observed: health, conflictingHP },
      }
    if (m.overlap) {
      // An overlapping refresh is not a proven post-result equipment read.
      // It corroborates HP only; never use it to waive a damage warning.
      const paired = {
        ...m,
        health,
        observed: health,
        conflictingHP,
        refreshDamage: null,
        refresh: null,
        pairDeck: true,
        observedSlots: null,
      }
      return consistentPair(paired, stock)
        ? {
            ...paired,
            unknown: paired.radarPhase || !!paired.conflictingHP,
            unmodeled: paired.radarPhase || !!paired.conflictingHP,
          }
        : null
    }
    return {
      ...m,
      ...loadouts,
      verifiedHealth: health,
      health,
      observed: health,
      conflictingHP,
      refreshDamage: null,
      unknown: !!conflictingHP,
      unmodeled: !!conflictingHP,
      complete: true,
      final: null,
      escape: null,
      refresh: null,
    }
  }
  // Keep a bound visit for a fresh ship refresh, but no previous clearance.
  return uncertain(m)
}
function battleVisit(m) {
  return (
    [4, 5].includes(m.event) || (m.event === 7 && Number.isInteger(m.eventKind) && m.eventKind > 0)
  )
}
function retreatReady(m, stock) {
  const result = stock.battle?.result
  return (
    current(m, stock) &&
    battleVisit(m) &&
    m.route === true &&
    m.finished === true &&
    m.resultMatched === true &&
    m.resultVerified === true &&
    m.phaseBound === true &&
    m.phases > 0 &&
    typeof m.retreatRank === 'string' &&
    result?.valid === true &&
    result.map === m.area * 10 + m.map &&
    result.mapCell === m.node &&
    result.time === m.time &&
    result.rank === m.retreatRank &&
    result.combined === (m.targets.length === 2)
  )
}
function consistentPair(m, stock) {
  return (
    m.resultMatched &&
    ((m.radarPhase && m.unknown && Array.isArray(m.health)) ||
      (m.complete && (!m.unknown || m.unmodeled) && same(m.resultHealth, m.health))) &&
    m.rows.every((r, i) => !r || stock.info.ships[r.id]?.api_nowhp === m.health[i])
  )
}
function inspect(m, stock, action, skipTerminal, damageControl, tolerance) {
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
  if (!m.health || (!m.finished && !m.complete && !m.unmodeled))
    return { visit, unknown: true, severe: [] }
  const uncertain = !m.complete || m.unknown || changed || stale || !!m.conflictingHP?.some(hp)
  const terminal = uncertain ? null : terminalMove(m, action)
  if (terminal && skipTerminal === true) return { visit, unknown: false, severe: [], terminal }
  const escaped = new Set(m.escaped.flatMap((i) => (m.rows[i] ? [m.rows[i].id] : [])))
  const decks = m.decks.map((x) => ({
    ...x,
    slots: x.slots.map((id) => (escaped.has(id) ? -1 : id)),
  }))
  // Expose positive Redux damage evidence without declaring an unverified cache safe.
  const ships = m.rows.flatMap((r, i) =>
    r
      ? [
          {
            ...r,
            hp: Math.min(
              m.conflictingHP?.[i] ?? Infinity,
              (changed || (m.unknown && m.unmodeled)) &&
                hp(stock.info.ships[r.id]?.api_nowhp) &&
                stock.info.ships[r.id].api_nowhp <= r.max
                ? Math.min(
                    m.health[i],
                    stock.info.ships[r.id].api_nowhp,
                    m.verifiedHealth?.[i] ?? Infinity
                  )
                : m.health[i]
            ),
          },
        ]
      : []
  )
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
  return {
    visit,
    ships,
    terminal,
    unknown,
    severe,
    protection: [...protection],
    ...(tolerance
      ? { active: ships.filter((r) => !escaped.has(r.id)), activeQualified: !uncertain, decks }
      : {}),
  }
}
// A plugin attached mid-sortie has no paired departure. The current Redux
// roster can expose damage, but cannot grant terminal, escape, or damage-control
// clearance, or turn an otherwise unverified visit into an assessed safe one.
function initialDamage(stock) {
  const s = stock.sortie
  const active = s?.sortieStatus
  if (
    !Array.isArray(active) ||
    active.length !== 4 ||
    active.some((v) => typeof v !== 'boolean') ||
    ![0, 1, 2, 3].includes(s.combinedFlag) ||
    !/^\d{2,4}$/.test(String(s.sortieMapId)) ||
    !hp(s.currentNode) ||
    !Array.isArray(stock.info?.fleets)
  )
    return null
  const targets = [1, 2, 3, 4].filter((id) => active[id - 1])
  if (
    (!(targets.length === 1) &&
      !(targets.length === 2 && targets[0] === 1 && targets[1] === 2 && s.combinedFlag)) ||
    (targets.length === 1 && targets[0] === 1 && s.combinedFlag)
  )
    return null
  const r = roster(stock, targets)
  if (!r) return null
  const ships = r.rows.flatMap((row) =>
    row ? [{ ...row, hp: stock.info.ships[row.id].api_nowhp }] : []
  )
  const severe = scanTaiha(NEXT, { decks: r.decks, ships }, targets).severe
  return { ships, severe }
}
function assess(
  m,
  stock,
  action,
  enabled,
  skipTerminal,
  damageControl,
  preferences,
  initializing = false
) {
  const tolerance = preferences?.MODERATE_DAMAGE || preferences?.MINOR_DAMAGE
  const data =
    enabled || tolerance
      ? inspect(m, stock, action, skipTerminal, damageControl, tolerance)
      : { severe: [], unknown: false }
  if (enabled && initializing && data.unknown) {
    const observed = initialDamage(stock)
    if (observed) {
      data.ships ??= observed.ships
      const seen = new Set(data.severe.map((r) => r.id))
      data.severe.push(...observed.severe.filter((r) => !seen.has(r.id)))
    }
  }
  const issues = []
  let missingEvidence = false
  if (tolerance && !(data.terminal && skipTerminal)) {
    for (const [flag, threshold, kind] of [
      ['MODERATE_DAMAGE', 'moderateThreshold', 'Moderate damage'],
      ['MINOR_DAMAGE', 'minorThreshold', 'Minor damage'],
    ]) {
      if (!preferences[flag]) continue
      if (!data.activeQualified || !data.active?.length) {
        missingEvidence = true
        continue
      }
      // Each qualified living HP contributes at most once. An unresolved row
      // may increase the count, but cannot erase an independently known warning.
      const valid = (r) =>
        Number.isSafeInteger(r.hp) && Number.isSafeInteger(r.max) && r.hp > 0 && r.hp <= r.max
      const missing = data.active.filter((r) => !valid(r)).length
      const rows = data.active.filter(
        (r) =>
          valid(r) &&
          4 * r.hp > r.max &&
          (flag === 'MODERATE_DAMAGE'
            ? 2 * r.hp <= r.max
            : 2 * r.hp > r.max && 4 * r.hp <= 3 * r.max)
      )
      if (missing && rows.length + missing >= preferences[threshold]) missingEvidence = true
      if (rows.length >= preferences[threshold])
        issues.push(
          issue(kind + ': {actual} (threshold {required}).', {
            actual: rows.length,
            required: preferences[threshold],
          }),
          ...rows.map((r) =>
            issue('{ship}: HP {hp}/{max}.', { ship: '#' + r.id, hp: r.hp, max: r.max })
          )
        )
    }
  }
  if (missingEvidence) issues.unshift(issue('Damage tolerance evidence unavailable.', {}, true))
  const heavyUnknown = enabled && data.unknown,
    heavy = enabled ? data.severe : []
  const confirm = heavyUnknown || heavy.length > 0 || issues.length > 0
  return {
    data,
    verdict: {
      kind: confirm ? 'confirm' : 'allow',
      status:
        heavy.length || issues.some((x) => !x.unknown)
          ? 'KNOWN_RISK'
          : confirm
          ? 'UNKNOWN'
          : 'NO_OBJECTION',
      terminal: !data.unknown && data.terminal,
      protection: new Map(data.protection),
      severe: heavy,
      ...(issues.length ? { issues } : {}),
      uncertain: heavyUnknown ? ['Post-battle HP or fleet unverified'] : [],
    },
  }
}
module.exports = {
  NEXT,
  start,
  arrive,
  request,
  evidence,
  assess,
  current,
  battleVisit,
  retreatReady,
  isResult,
  refreshPair,
  recognized,
  consistentPair,
  rejectRefresh,
  observeRefreshDamage,
}
