'use strict'
const fleet = require('../engine/projection.cjs')
const asset = require('../engine/asset-projection.cjs')
const { fromStore } = require('../engine/master-data.cjs')
const { participants, eventMaps } = require('../engine/combined.cjs')
const R = require('../bridge/request-interpreter.cjs')
const { evaluateAction } = require('../engine/engine.cjs')
const {
  createRuntimeState,
  PORT,
  GEAR,
  REQUIRE,
  readPaths,
  passiveAdvanceRead,
  recognized,
  observedEndpoint,
  startupPath,
} = require('./runtime-state.cjs')
const extra = require('./runtime-evidence.cjs')
const policy = require('../settings/player-settings.cjs')
const monitor = require('./sortie-monitor.cjs')
const { SHIP3, SHIPDECK, CHARGE } = require('./runtime-delta.cjs')
const MAPINFO = '/kcsapi/api_get_member/mapinfo'
const readiness = require('../engine/readiness-evidence.cjs')
const airBase = require('./air-base-readiness.cjs')
const expeditionProvider = require('./expedition-provider.cjs')
const { applies: expeditionApplies } = require('../rules/expedition-requirements.cjs')
const DISPATCH = '/kcsapi/api_req_mission/start'
const DECK = '/kcsapi/api_get_member/deck'
const targets = Object.freeze({
  '/kcsapi/api_req_map/start': R.START,
  [DISPATCH]: R.EXP_ACTION,
  '/kcsapi/api_req_kousyou/destroyship': R.SHIP_ACTION,
  '/kcsapi/api_req_kousyou/destroyitem2': R.GEAR_ACTION,
  '/kcsapi/api_req_kaisou/powerup': R.MOD_ACTION,
  '/kcsapi/api_req_kousyou/remodel_slot': R.IMP_ACTION,
  '/kcsapi/api_req_quest/clearitemget': R.QUEST_ACTION,
  '/kcsapi/api_req_member/itemuse': R.ITEM_ACTION,
  [monitor.NEXT]: R.ADVANCE,
})
const routes = Object.freeze([
  '/kcsapi/api_req_map/start',
  fleet.CHART,
  '/kcsapi/api_get_member/mapinfo',
  PORT,
  '/kcsapi/api_get_member/mission',
  '/kcsapi/api_get_member/practice',
  '/kcsapi/api_req_member/get_practice_enemyinfo',
  '/kcsapi/api_get_member/material',
  '/kcsapi/api_get_member/ndock',
  '/kcsapi/api_get_member/unsetslot',
  '/kcsapi/api_get_member/preset_deck',
  ...Object.keys(targets)
    .slice(1)
    .filter((path) => path !== monitor.NEXT),
  GEAR,
  REQUIRE,
  extra.QUEST,
  extra.ITEMS,
  extra.DETAIL,
  monitor.NEXT,
])
const member = (v) =>
  typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v)
    ? v
    : Number.isSafeInteger(v) && v > 0
    ? String(v)
    : null

const updates = require('./inventory-update.cjs')
const copyRules = require('../rules/copy-rules.cjs')
// The validated action already includes the powerup retention default.
function gearCopyApplies(action) {
  return (
    copyRules.gear.actions.includes(action.action) &&
    !(
      action.valid === true &&
      [R.SHIP_ACTION, R.MOD_ACTION].includes(action.action) &&
      action.discard === 'RETAIN'
    )
  )
}
// Depend only on protections registered for this action. An unscoped
// caller keeps the original requirement for all configured copies.
function copyScope(s, action) {
  if (!s || !action?.valid) return s
  const ship = s.SHIP_COPY && copyRules.ship.actions.includes(action.action)
  const gear = s.GEAR_COPY && gearCopyApplies(action)
  return {
    ...s,
    SHIP_COPY: ship,
    GEAR_COPY: gear,
    shipCopies: ship ? s.shipCopies : [],
    gearCopies: gear ? s.gearCopies : [],
  }
}

const account = (state) => member(state?.info?.basic?.api_member_id)
const { plan } = require('../rules/leveling.cjs')
function createFleet(store, reportUnknown, clock) {
  return monitorFleet(store, reportUnknown, clock, false)
}
function createMaskingFleet(store) {
  const { retire, ingest, reset, leveling } = monitorFleet(store, undefined, undefined, true)
  return { retire, ingest, reset, leveling }
}
function monitorFleet(
  store,
  reportUnknown = () => {},
  clock = () => performance.now(),
  maskingOnly
) {
  let identity = account(store.getState()),
    events = [],
    pending = null,
    companion = null,
    version = 0,
    passiveVersion = 0,
    changing = false
  let chargeGear = null
  let readinessPort = null,
    airHold = null,
    moveWarnings = null,
    readinessDispatch = null
  let producer = null,
    conflict = false,
    released = null,
    departure = null,
    map = null
  const evidence = createRuntimeState({ clock })
  // Poi delivers responses without a unique request ID. Keep unresolved
  // reads across account/visit resets; all overlapping replies are ambiguous,
  // regardless of arrival order. A bounded debt cannot become trusted again
  // by overflowing or by resetting local projections.
  const reads = new Map()
  function invalidateRead(path) {
    const entry = reads.get(path)
    if (entry) entry.ambiguous = true
  }
  function observeRead(kind, d) {
    if (![SHIP3, SHIPDECK, MAPINFO].includes(d.path) && !airBase.applies(d.path)) return true
    const entry = reads.get(d.path)
    if (kind === 'request') {
      if (!entry) reads.set(d.path, { count: 1, first: d.time, ambiguous: false })
      else {
        entry.ambiguous = true
        if (entry.count < 64) entry.count++
        else entry.overflow = true
      }
      return true
    }
    if (!entry || !Number.isSafeInteger(d.time) || d.time < entry.first) return false
    const trusted = !entry.ambiguous
    if (!entry.overflow && --entry.count === 0) reads.delete(d.path)
    return trusted
  }
  // An already logged-in account can have an equipment index from before On.
  let existing = identity ? store.getState().info?.equips : null
  // Only expedition checks require uninterrupted identity through the first
  // port. Restoring the original dictionary cannot undo an observed swap.
  let activationGearChanged = false
  function discardDispatch() {
    readinessDispatch = null
    readinessPort = null
  }
  function reset() {
    chargeGear = null
    for (const path of reads.keys()) invalidateRead(path)
    readinessPort = null
    airHold = null
    moveWarnings = null
    readinessDispatch = null
    departure = null
    map = null
    released = null
    events = []
    pending = companion = null
    producer = null
    changing = false
    conflict = false
    version++
    existing = null
    identity = account(store.getState())
    evidence.reset()
  }
  function observe() {
    const state = store.getState()
    if (identity !== account(state)) {
      // Poi may publish the new account in Redux between the request and
      // response events. Carry only the producer path and time across it.
      const opening = producer
      reset()
      if (opening && identity) {
        producer = opening
        pending = opening.path
        evidence.request(opening)
      }
      return false
    }
    if (existing && state.info?.equips !== existing) activationGearChanged = true
    evidence.observeStock(state)
    if (moveWarnings)
      moveWarnings = evidence.status().port ? readiness.retain(moveWarnings, state) : null
    if (airHold && !airBase.unchanged(airHold, state, clock())) airHold = null
    readinessPort = evidence.status().port
      ? readiness.retain(readinessPort, state, pending === CHARGE)
      : null
    if (
      readinessDispatch &&
      (!readinessPort || !readiness.observeDispatch(readinessDispatch, state))
    )
      discardDispatch()
    return true
  }
  function ingest(kind, d, activating = false) {
    moveWarnings = null
    const state = store.getState()
    const observed = observe()
    const trusted = observeRead(kind, d)
    // Even a read interleaved with the air-base mutation makes this
    // particular carry-over ineligible. Other evidence follows normal rules.
    if (airHold && (kind !== 'response' || d.path !== airHold.path)) airHold = null
    if (!observed && kind === 'response' && !producer) {
      if (d.path === GEAR) evidence.response(d, state)
      return false
    }
    // A navigation event can interleave with another read, a PORT, or
    // a confirmed disposal. It must not consume that exchange's pairing.
    if (readPaths.includes(d.path) || evidence.separateGear(kind, d.path)) {
      if (kind === 'request') {
        if (
          d.path === DECK &&
          readinessDispatch &&
          !readiness.beginDispatchDeck(readinessDispatch, d)
        )
          discardDispatch()
        if (!evidence.request(d)) reset()
        return false
      }
      const ok = evidence.response(d, state)
      // Matched passive reads invalidate ordinary inventory decisions as before.
      // Advance binds to the actual roster, HP, battle and route below.
      if (ok && passiveAdvanceRead(d.path)) passiveVersion++
      else version++
      if (!evidence.status().synchronized) {
        reset()
        return false
      }
      if (d.path === MAPINFO) events = ok && trusted ? eventMaps(d.body) : []
      if (ok && d.path === '/kcsapi/api_get_member/ship2')
        map = monitor.observeRefreshDamage(map, state, d.body)
      if (!ok || !evidence.status().port) discardDispatch()
      if (d.path === DECK && readinessDispatch) {
        if (readiness.confirmDispatchDeck(readinessDispatch, d)) readinessDispatch = null
        else discardDispatch()
      }
      if (!pending && !evidence.status().reading) changing = false
      return ok
    }
    if (kind === 'request') {
      const unrecognized =
        !Object.hasOwn(targets, d.path) && !recognized(d.path) && !monitor.recognized(d.path)
      if (unrecognized && !observedEndpoint(d.path)) reportUnknown(d.path)
      if (unrecognized || startupPath(d.path)) {
        // A new session or unfamiliar action may invalidate event eligibility.
        events = []
        invalidateRead(MAPINFO)
      }
      if (d.path === PORT && pending === GEAR && evidence.moveGearToSide()) pending = null
      const overlap =
        pending &&
        !companion &&
        map?.phases > 0 &&
        !map.finished &&
        !map.overlap &&
        monitor.current(map, state) &&
        evidence.status().synchronized &&
        monitor.refreshPair(pending, d.path)
      if (overlap) companion = pending
      else if (pending) reset()
      // Matched resupply does not change morale. A dispatch retires the sent
      // roster, but can preserve other fleets after a corroborated reply.
      // Any new mutation supersedes an unresolved departure. A later deck
      // response must not be allowed to restore that old evidence.
      if (readinessDispatch) discardDispatch()
      if (!maskingOnly && airBase.applies(d.path) && readinessPort && !evidence.status().reading)
        airHold = airBase.begin(d, evidence.read(state), readinessPort, clock())
      if (d.path === DISPATCH) {
        readinessDispatch = !evidence.status().reading
          ? readiness.beginDispatch(readinessPort, evidence.read(state).projection, d)
          : null
        if (!readinessDispatch) readinessPort = null
      } else if (d.path !== GEAR && d.path !== CHARGE) readinessPort = null
      if (!maskingOnly && d.path === CHARGE)
        chargeGear = { before: evidence.expeditionGear(state), after: 'PENDING' }
      if (d.path === PORT || d.path === REQUIRE) chargeGear = null
      pending = d.path
      producer = [PORT, REQUIRE].includes(d.path)
        ? { method: d.method, path: d.path, time: d.time }
        : null
      if (d.path === PORT) {
        invalidateRead(MAPINFO)
        events = []
        map = null
      }
      if (d.path === routes[0] || d.path === monitor.NEXT) {
        departure = targets[d.path] === released?.action ? released.monitor : null
        map = null
      }
      map = monitor.request(map, d)
      if (overlap && map) map = { ...map, overlap: true }
      const requested = evidence.request(
        d,
        targets[d.path] === released?.action ? released : null,
        !!overlap,
        unrecognized
      )
      if (overlap && !requested) reset()
      released = null
      return false
    }
    if (!trusted && [SHIP3, SHIPDECK].includes(d.path)) {
      // A completed but ambiguous read may drain its slot; it supplies no
      // inventory, HP, route or damage-control authority. Do not consume a
      // different in-flight exchange or discard known lower battle HP.
      if (companion === d.path) [pending, companion] = [companion, pending]
      if (pending === d.path) {
        pending = companion
        companion = null
        evidence.response(d, state, false, true)
      } else evidence.retire()
      map = monitor.rejectRefresh(map)
      version++
      if (!pending) changing = false
      return false
    }
    if (companion === d.path) [pending, companion] = [companion, pending]
    const paired = pending === d.path
    pending = companion
    companion = null
    version++
    if (producer) {
      conflict = member(d.body?.api_basic?.api_member_id) !== identity
      producer = null
      if (conflict) {
        evidence.reset()
        return false
      }
    }
    const warm = existing && d.path === PORT && paired && state.info?.equips === existing
    existing = null
    // Confirm the same roster, map, deck, first node and history in Poi's
    // reducer before a freshly enabled mask can follow this departure.
    const firstVisit =
      maskingOnly &&
      paired &&
      !conflict &&
      departure &&
      d.path === routes[0] &&
      (d.body?.api_result == null || d.body.api_result === 1)
        ? monitor.arrive(departure, state, d.body, true)
        : null
    const ok = evidence.response(d, state, warm, false, firstVisit ? identity : null)
    if (ok && warm && activating && !maskingOnly && !activationGearChanged)
      evidence.confirmExpeditionPort(state)
    if (
      d.path === PORT ||
      startupPath(d.path) ||
      (!Object.hasOwn(targets, d.path) && !recognized(d.path) && !monitor.recognized(d.path))
    ) {
      invalidateRead(MAPINFO)
      events = []
    }
    if (!paired || !evidence.status().synchronized) {
      reset()
      return false
    }
    if (d.path === CHARGE && chargeGear)
      chargeGear.after = ok ? evidence.expeditionGear(state) : 'UNCONFIRMED'
    if (airHold) {
      const held = airHold
      airHold = null
      if (ok && trusted && evidence.status().port) {
        // Ambiguous MOVE replies cannot restore the port hold. Preserve only
        // potential low-morale warnings until the next event, never clearance.
        const warnOnly = () => {
          // The only selectable morale thresholds are 20 and 30. Apply the
          // current setting again when assessing the actual departing fleet.
          moveWarnings = new Map()
          for (const [id, { master, cond, duty, fuel, bull }] of held.observations) {
            if (Number.isSafeInteger(cond) && cond < 30)
              moveWarnings.set(id, { master, cond, duty, fuel, bull })
          }
        }
        if (airBase.matches(held, d, warnOnly)) readinessPort = held.observations
      }
    }
    if ([GEAR, CHARGE, DISPATCH].includes(d.path) && (!ok || !evidence.status().port))
      readinessPort = null
    if (d.path === CHARGE && ok && evidence.status().port)
      readinessPort = readiness.confirmCharge(readinessPort, state)
    if (d.path === DISPATCH) {
      const result =
        ok && readinessPort ? readiness.confirmDispatch(readinessDispatch, d) : 'invalid'
      if (result === 'invalid') discardDispatch()
      else if (result === 'confirmed') readinessDispatch = null
    }
    if (d.path === PORT && ok)
      readinessPort = readiness.retain(readiness.capture(d.body?.api_ship, state), state)
    if (d.path === routes[0] || d.path === monitor.NEXT) {
      map =
        maskingOnly && d.path === routes[0]
          ? ok
            ? firstVisit
            : null
          : departure && ok
          ? monitor.arrive(departure, state, d.body, d.path === routes[0])
          : null
      departure = null
    } else if (map) {
      const overlap = map.overlap
      map = monitor.evidence(map, state, d, !!ok)
      if (map && monitor.isResult(d.path)) map = { ...map, resultVerified: !!ok }
      if (
        overlap &&
        (evidence.status().account !== 'BOUND' ||
          !evidence.status().master ||
          (monitor.isResult(d.path) && !ok))
      )
        map = null
    }
    if (!pending) changing = false
    return !!ok || Object.hasOwn(targets, d.path)
  }
  // Only complete, account-matched sources can establish that a copy is gone.
  // A partial Redux update alone must never edit the player's selections.
  function inventory(path) {
    if (!identity || pending || changing || conflict || account(store.getState()) !== identity)
      return null
    const action = targets[path]
    const remodeled = path === '/kcsapi/api_get_member/ship3' ? evidence.status().remodeled : null
    const ship = path === PORT || remodeled || action === R.SHIP_ACTION || action === R.MOD_ACTION
    const gear =
      path === REQUIRE ||
      path === GEAR ||
      (path === PORT && evidence.status().portGear) ||
      updates.managed.has(action) ||
      remodeled
    if (!ship && !gear) return null
    const state = evidence.read(store.getState(), !!gear)
    if (!state.contextReady) return null
    return {
      member: identity,
      remodeled,
      shipCopies: ship ? state.assets.port : null,
      gearCopies:
        gear && state.assets.gearRetirement && !evidence.status().refitting
          ? state.assets.gear
          : null,
    }
  }
  // Only a valid dismantle can wait behind existing read-only requests.
  // Bind the selected owned IDs to the same masters across the refresh.
  function dismantleSelection(action) {
    if (
      action.action !== R.GEAR_ACTION ||
      !action.valid ||
      !identity ||
      conflict ||
      !evidence.status().synchronized
    )
      return null
    const stock = store.getState()
    if (account(stock) !== identity) return null
    const items = action.ids.map((id) => stock.info.equips?.[id])
    if (
      items.some(
        (item, i) => item?.api_id !== action.ids[i] || !asset.positive(item.api_slotitem_id)
      )
    )
      return null
    return JSON.stringify([identity, items.map((e) => [e.api_id, e.api_slotitem_id])])
  }
  function waitingForRead() {
    const status = evidence.status()
    return !status.refitting && (pending === GEAR || (!pending && !changing && status.reading))
  }
  function leveling(p, request = false) {
    if (!identity || conflict || pending || changing) return null
    const stock = store.getState()
    if (!map || account(stock) !== identity || !monitor.current(map, stock)) return null
    if (monitor.retreatReady(map, stock)) {
      const rule = plan(stock.sortie, p.leveling, true)
      if (rule) return rule
    }
    if (request || map.finished || map.phases || !monitor.battleVisit(map)) return null
    return plan(stock.sortie, p.leveling)
  }
  function assess(action, p, initializing = false) {
    if (
      !observe() ||
      !identity ||
      conflict ||
      !action.valid ||
      !Object.values(targets).includes(action.action)
    )
      throw Error('IDENTITY')
    const stock = store.getState()
    const status = evidence.status()
    if (
      changing ||
      pending ||
      (action.action === R.ADVANCE ? status.advanceReading : status.reading)
    )
      throw Error('REFRESH')
    if (action.action === R.ADVANCE) {
      const { data, verdict } = monitor.assess(
        map,
        stock,
        action,
        p.SORT01,
        p.skipTaiha22B,
        p.damageControl,
        p,
        initializing
      )
      const state = {
        assets: {
          master: fromStore(stock),
          port: data.ships ?? [],
          fleet: data.decks ? { decks: data.decks } : undefined,
        },
      }
      const s = stock.sortie,
        r = stock.battle?.result,
        phase = stock.battle?._status
      // A pending choice must still describe the same participants, phase,
      // escape state, loadout and HP, even if both assessments are uncertain.
      const participants = stock.info?.fleets?.map(
        (d, i) =>
          s?.sortieStatus?.[i] && [
            d?.api_id,
            d?.api_ship?.map((id) => {
              const ship = stock.info.ships?.[id]
              return [
                id,
                ship?.api_ship_id,
                ship?.api_nowhp,
                ship?.api_maxhp,
                ship?.api_slot,
                ship?.api_slot_ex,
              ]
            }),
          ]
      )
      const stamp = JSON.stringify([
        identity,
        version,
        s?.sortieMapId,
        s?.currentNode,
        s?.combinedFlag,
        s?.sortieStatus,
        s?.spotHistory,
        s?.escapedPos,
        s?._toEscapeIdx,
        participants,
        phase?.currentCell,
        phase?.time,
        phase?.battle?.packet?.length,
        phase?.result?.deckHp,
        r?.valid,
        r?.time,
        r?.map,
        r?.mapCell,
        r?.rank,
        r?.combined,
        r?.deckShipId,
        r?.deckHp,
        data,
      ])
      return { state, verdict, stamp }
    }
    let state = evidence.read(stock)
    const settings = copyScope(policy.settings(p), action)
    const expeditionOptional =
      action.action === R.EXP_ACTION &&
      expeditionApplies(action) &&
      (settings.EXPED_REQUIREMENTS || settings.EXPED_GREAT_SUCCESS)
    if (action.action === R.ITEM_ACTION) {
      settings.ITEM_USE = settings.ITEM_RIBBON =
        action.itemId === 98 ? p.ribbonProtection : action.itemId === 99 && p.sashProtection
      settings.ITEM_GOAL = action.itemId === 68 && settings.sauryEnabled
    }
    if (action.action === R.EXP_ACTION && (settings.EXPED01 || expeditionOptional)) {
      // Use the same committed fleet, owned ship and master values as Poi's
      // expedition panel. This projection belongs to this request alone.
      const status = evidence.status()
      const bound =
        state.contextReady &&
        status.account === 'BOUND' &&
        status.fullPorts > 0 &&
        status.synchronized &&
        !status.refitting
      const ships = bound ? asset.indexedRows(stock.info?.ships, 2048) : null
      const projection = fleet.projectFleetFacts(stock.info?.fleets, ships)
      state = {
        ...state,
        projection,
        assets: {
          ...(expeditionOptional ? state.assets : {}),
          master: bound ? fromStore(stock) : null,
          fleet: projection,
          port: asset.projectShipFacts(ships),
        },
        currentSupply: bound,
      }
    }
    if (expeditionOptional) {
      state.expeditionGear = evidence.expeditionGear(stock)
      if (state.expeditionGear === 'RECOVERED') state.expeditionRows = evidence.recoveredRows(stock)
      state.chargeGear = chargeGear && { ...chargeGear }
    }
    if (action.action === R.START) {
      // A stable selected deck can show positive damage even without a matched
      // PORT. Uncorroborated stock can never clear a departure.
      if (!state.projection) {
        const ships = asset.indexedRows(stock.info?.ships, 2048)
        const projection = fleet.projectFleetFacts(stock.info?.fleets, ships)
        state = {
          projection,
          commit: 'UNKNOWN',
          flag: stock.sortie?.combinedFlag,
          assets: { master: fromStore(stock), port: asset.projectShipFacts(ships) },
        }
      }
      const second = state.projection?.decks[1]
      if (
        state.mode === 'observed' &&
        second?.id === 2 &&
        second.slots[0] > 0 &&
        second.slots.length === 6 &&
        second.mission?.[0] === 0 &&
        second.mission[1] === 0 &&
        (second.mission.length === 2 || second.mission[2] === 0) &&
        fleet.ordinaryStart(state.projection, action.deckId, action.areaId, action.mapId)
      )
        state.ordinaryPort = true
      if (state.flag > 0 && state.projection) {
        state.participation = participants({ ...state, events }, action)
        if (state.commit !== 'MATCH')
          state.participation = {
            ...state.participation,
            qualified: false,
            reason: 'Unconfirmed fleet',
          }
      }
    }
    if (
      (action.action === R.START &&
        (settings.MORALE || settings.EMPTY_SHIP || settings.EMPTY_SLOTS)) ||
      expeditionOptional
    )
      state.readiness = readiness.selected(
        action,
        state,
        stock,
        readinessDispatch ? null : readinessPort,
        settings.MORALE === true,
        action.action === R.START && settings.EMPTY_SLOTS && !state.assets.gear
          ? evidence.checkSlot
          : null
      )
    if (moveWarnings && action.action === R.START && settings.MORALE) {
      for (const row of state.readiness ?? []) {
        const prior = moveWarnings.get(row.id)
        if (
          prior &&
          row.cond === null &&
          prior.master === row.master &&
          prior.cond === row.currentCond &&
          prior.cond < settings.moraleThreshold
        )
          row.cond = prior.cond
      }
    }
    if (expeditionOptional) {
      state.expeditionLos = expeditionProvider.readIndependentLos(stock, action, state)
      state.expeditionProvider = expeditionProvider.read(stock, action, state, settings)
    }
    if (state.expeditionProvider && store.getState() !== stock) throw Error('REFRESH')
    let verdict = evaluateAction({ action, state, settings })
    // Before a port observation, Poi's current owned rows can identify positive
    // per-copy, investment, material and supply risks. Never infer adequate
    // inventory counts or give a clearance from an unqualified cached roster.
    if (
      initializing &&
      verdict.kind === 'confirm' &&
      verdict.status === 'UNKNOWN' &&
      !verdict.severe.length
    ) {
      const rows = asset.indexedRows(stock.info?.ships, 2048)
      const projection = fleet.projectFleetFacts(stock.info?.fleets, rows)
      const observed = {
        ...state,
        initializationObservation: true,
        projection: state.projection ?? projection,
        currentSupply: action.action === R.EXP_ACTION && !!projection,
        assets: {
          ...state.assets,
          master: state.assets?.master ?? fromStore(stock),
          port: state.assets?.port ?? asset.projectShipFacts(rows),
          gear: state.assets?.gear ?? asset.gearFrom(asset.indexedRows(stock.info?.equips, 8192)),
          fleet: state.assets?.fleet ?? projection,
        },
      }
      const positiveRules = new Set([
        'SHIP_COPY',
        'GEAR_COPY',
        'SHIP03',
        'EQ04',
        'SHIP07',
        'EXPED01',
        'SORTIE_SUPPLIES',
        'SHIP02',
        'EQ02',
      ])
      const scoped = { ...settings }
      for (const rule of require('../engine/criteria.cjs').registry)
        if (!positiveRules.has(rule.id)) scoped[rule.id] = false
      const positive = evaluateAction({ action, state: observed, settings: scoped })
      // A recognized conditional material remains an intentional warning:
      // its game mechanics, not the absence of a startup roster, are uncertain.
      const owned = new Set(observed.assets.port?.map((r) => r.id))
      const knownMaterials =
        action.action === R.MOD_ACTION &&
        owned.has(action.targetId) &&
        action.ids.every((id) => owned.has(id))
      const findings =
        positive.presentationNotices?.filter(
          (n) => n.status === 'KNOWN_RISK' || (knownMaterials && n.ruleId === 'SHIP07')
        ) ?? []
      if (findings.length) {
        const ids = new Set(findings.map((n) => n.ruleId))
        verdict = {
          ...verdict,
          status: positive.status,
          initializationRisk: true,
          severe: positive.severe,
          presentationNotices: [
            ...findings,
            ...(verdict.presentationNotices ?? []).filter((n) => !ids.has(n.ruleId)),
          ],
        }
        state = observed
      }
    }
    const stamp = JSON.stringify([
      identity,
      version + passiveVersion,
      state.projection,
      state.flag,
      state.mode,
      state.participation,
      state.assets.port,
      state.assets.gear,
      ...(state.expeditionRows ? [state.expeditionRows] : []),
      state.assets.detail,
      state.assets.quest,
      state.assets.items,
      ...(state.readiness ? [state.readiness] : []),
      ...(state.expeditionProvider ? [state.expeditionProvider] : []),
      ...(state.expeditionLos ? [state.expeditionLos] : []),
      verdict,
    ])
    return { state, verdict, stamp }
  }
  function retire(action) {
    // Approval does not prove consumption. Wait for the actual stock commit.
    if (action.action === R.START)
      released = {
        ...action,
        monitor: monitor.start(store.getState(), action),
      }
    else if (action.action === R.ADVANCE)
      released = { ...action, monitor: map && { ...map, choice: action.cell } }
    else released = updates.managed.has(action.action) ? action : null
    version++
  }
  return {
    leveling,
    checkpoint() {
      if (
        maskingOnly ||
        !identity ||
        pending ||
        companion ||
        conflict ||
        changing ||
        producer ||
        released ||
        map ||
        readinessDispatch ||
        reads.size
      )
        return null
      return evidence.checkpoint(store.getState())
    },
    resume: evidence.resume,
    retire,
    assess,
    reset,
    observe,
    ingest,
    inventory,
    dismantleSelection,
    waitingForRead,
    diagnosticRefresh() {
      if (companion || (pending && map?.overlap)) return 'BATTLE_RESULT_AND_SHIP_DECK'
      if (pending === GEAR) return 'EQUIPMENT_LIST'
      if (pending === PORT) return 'PORT'
      if (pending === REQUIRE) return 'REQUIRE_INFO'
      if (pending === '/kcsapi/api_get_member/ship_deck') return 'SHIP_DECK'
      if (pending === '/kcsapi/api_get_member/ship3') return 'SHIP_DETAILS'
      if (
        pending === '/kcsapi/api_req_sortie/battleresult' ||
        pending === '/kcsapi/api_req_combined_battle/battleresult'
      )
        return 'BATTLE_RESULT'
      if (pending || changing) return 'OTHER_REFRESH'
      return evidence.status().reading ? 'NAVIGATION_READ' : 'NONE'
    },
    settingsChanged() {
      version++
    },
    changing() {
      changing = true
      version++
    },
    resultReady: () =>
      !!(
        identity &&
        !conflict &&
        !pending &&
        !changing &&
        map?.finished &&
        map.resultMatched &&
        monitor.current(map, store.getState())
      ),
    // The monitor pairs the requested deck selector and owned roster
    // with the matching response and Poi's committed HP, even after PORT expiry.
    deckReady: () =>
      !!(
        identity &&
        !conflict &&
        !pending &&
        !changing &&
        map?.finished &&
        map.observedSlots &&
        monitor.current(map, store.getState())
      ),
    pairReady: () =>
      !!(
        identity &&
        !conflict &&
        !pending &&
        !changing &&
        map?.finished &&
        map.resultMatched &&
        (map.pairDeck || map.observedSlots) &&
        map.resultVerified &&
        (map.resultHealth || map.radarPhase) &&
        monitor.current(map, store.getState()) &&
        monitor.consistentPair(map, store.getState())
      ),
    refitting: () => evidence.status().refitting,
    sortieStatus(enabled, skipTerminal, damageControl) {
      const stock = store.getState()
      if (!map || !identity || conflict || !monitor.current(map, stock)) return null
      if (!enabled) return 'Sortie in progress. Heavy damage check off.'
      if (pending || changing || (!map.finished && !map.complete))
        return 'Sortie in progress. Tracking battle results.'
      const { data } = monitor.assess(
        map,
        stock,
        { recovery: 0, cell: null },
        true,
        skipTerminal,
        damageControl
      )
      if (data.unknown) return 'Sortie in progress. HP unverified. Check before advancing.'
      if (data.terminal)
        return (
          (data.severe.length ? 'Heavy damage (大破). ' : 'Sortie in progress. ') + data.terminal
        )
      if (data.severe.length) return 'Heavy damage (大破). Retreat recommended.'
      if (data.protection?.length) return 'Heavy damage (大破). Damage control equipped.'
      return 'Sortie in progress. Monitoring fleet HP.'
    },
    equipmentReady: () => evidence.status().gear,
    ready: () => {
      const status = evidence.status()
      return !!identity && !conflict && !pending && !changing && !status.reading && status.port
    },
    account: () => identity,
  }
}
module.exports = { createFleet, createMaskingFleet, routes, targets, PORT, account }
