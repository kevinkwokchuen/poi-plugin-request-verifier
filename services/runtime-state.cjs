'use strict'
// In-memory shadow evidence only. Never imports Electron, an IPC API or a transport.
const fleet = require('../engine/projection.cjs'),
  asset = require('../engine/asset-projection.cjs'),
  masterProjection = require('../engine/master-data.cjs')
const updates = require('./inventory-update.cjs')
const airBase = require('./air-base-readiness.cjs')
const delta = require('./runtime-delta.cjs'),
  extra = require('./runtime-evidence.cjs')
const PORT = '/kcsapi/api_port/port',
  REQUIRE = '/kcsapi/api_get_member/require_info',
  GEAR = '/kcsapi/api_get_member/slot_item',
  MASTER = masterProjection.PATH
// Observed read-only retrievals preserve matched projections. The bounded delta
// routes below require independent full projected Redux equality.
const reads = new Set([
  extra.QUEST,
  extra.ITEMS,
  fleet.CHART,
  '/kcsapi/api_get_member/mapinfo',
  '/kcsapi/api_get_member/base_air_corps',
  '/kcsapi/api_get_member/mission',
  '/kcsapi/api_get_member/practice',
  '/kcsapi/api_req_member/get_practice_enemyinfo',
  '/kcsapi/api_get_member/material',
  '/kcsapi/api_get_member/ndock',
  '/kcsapi/api_get_member/unsetslot',
  '/kcsapi/api_get_member/preset_deck',
  // Construction, development presets, decoration, fleet/ship lists, equipment
  // preset availability and improvement choices. No wildcard for member APIs.
  '/kcsapi/api_req_ranking/getlist',
  '/kcsapi/api_req_ranking/mxltvkpyuklh',
  '/kcsapi/api_get_member/record',
  '/kcsapi/api_get_member/picture_book',
  '/kcsapi/api_get_member/payitem',
  '/kcsapi/api_get_member/kdock',
  '/kcsapi/api_get_member/preset_dev_items',
  '/kcsapi/api_get_member/furniture',
  '/kcsapi/api_get_member/deck',
  '/kcsapi/api_get_member/ship2',
  // Presentation preference only; still reconcile real Redux changes.
  '/kcsapi/api_req_member/set_oss_condition',
  '/kcsapi/api_req_kaisou/can_preset_slot_select',
  '/kcsapi/api_req_kousyou/remodel_slotlist',
])
// Known routine mutations use the existing conservative bound Redux
// fallback. They cannot establish new inventory or fleet authority.
const routine = new Set([
  '/kcsapi/api_req_nyukyo/start',
  '/kcsapi/api_req_air_corps/supply',
  '/kcsapi/api_req_mission/result',
  '/kcsapi/api_req_practice/battle',
  '/kcsapi/api_req_practice/battle_result',
  '/kcsapi/api_req_hensei/preset_select',
  '/kcsapi/api_req_air_corps/change_name',
  '/kcsapi/api_req_air_corps/set_action',
  '/kcsapi/api_req_practice/midnight_battle',
])
// Startup settings reset Poi's sortie reducer; the incentive exchange has
// no dedicated reducer. Retain conservative fallback and event invalidation.
// Observed by owner, but response authority has not been established.
// Keep the unrecognized mutation fallback and event invalidation for all
// these paths. Only the fleet monitor can retain unchanged readiness across
// the two matched air-base exchanges.
const observedEndpoints = new Set([
  airBase.MOVE,
  airBase.PLANE,
  '/kcsapi/api_req_hensei/preset_register',
  '/kcsapi/api_req_mission/return_instruction',
  '/kcsapi/api_req_member/set_flagship_position',
])
const startupPaths = new Set([
  '/kcsapi/api_start2/get_option_setting',
  '/kcsapi/api_req_member/get_incentive',
])
const id = (v) =>
  typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v)
    ? v
    : Number.isSafeInteger(v) && v > 0
    ? String(v)
    : null
const valid = (d) =>
  d?.method === 'POST' &&
  typeof d.path === 'string' &&
  d.path.startsWith('/kcsapi/') &&
  Number.isSafeInteger(d.time) &&
  d.time >= 0
const rows = (v) => asset.indexedRows(v, 8192)
const same = asset.equal
const DISPATCH = '/kcsapi/api_req_mission/start',
  DECK = '/kcsapi/api_get_member/deck'
// Projectors return rows ordered by instance ID. A status change cannot
// establish ownership of a different instance or a different master.
const sameCopies = (before, after) =>
  Array.isArray(after) &&
  before.length === after.length &&
  before.every((x, i) => x.id === after[i].id && x.master === after[i].master)
function createRuntimeState({ clock = () => performance.now() } = {}) {
  let master = null,
    port = null,
    gear = null,
    member = null,
    pending = null,
    companion = null,
    lastTime = -1,
    blocked = false,
    desync = false,
    initialMaster = false,
    revision = 0,
    fullPorts = 0,
    quest = null,
    items = null,
    detail = null
  // These reads cannot supply a roster. Track multiplicity separately from
  // the single authoritative exchange. No payload, token or inventory copy.
  const navigation = new Map()
  // A full slot_item list can overlap a PORT or the remodeling ship3 reply.
  // Pair it independently and never infer removal from an unmatched list.
  let gearRead = null
  // Outstanding list debt survives local resets because Poi does not attach
  // a unique request identifier to a delivered response.
  let gearDebt = null,
    gearQuarantined = false
  // An attachment contradiction is not resolved by a repeated dictionary
  // populated from the same incomplete list, or by an unmatched PORT.
  let attachmentConflict = false
  // A matched port can corroborate attached items even if no complete list
  // was observed. Never expose these checks as inventory or renew its age.
  let slotChecks = null
  function captureSlots(info) {
    const known = new Map(homeGear?.rows.map((row) => [row.id, row.master]))
    const checks = new Map()
    for (const ship of port.ships) {
      if (!Array.isArray(ship.slots)) continue
      for (const [index, id] of [...ship.slots, ship.ex].entries()) {
        if (!asset.positive(id)) continue
        const item = info.equips?.[id]
        if (checks.has(id)) checks.set(id, 'DUPLICATE')
        else if (item?.api_id !== id || !asset.positive(item.api_slotitem_id))
          checks.set(id, 'MISSING_ITEM')
        else if (known.has(id) && known.get(id) !== item.api_slotitem_id)
          checks.set(id, 'ITEM_CONFLICT')
        else
          checks.set(id, {
            ship: ship.id,
            index: index === ship.slots.length ? -1 : index,
            master: item.api_slotitem_id,
          })
      }
    }
    return checks
  }
  function checkSlot(id, ship, master) {
    if (attachmentConflict || gearQuarantined || gearDebt || gearRead) return 'QUARANTINED'
    const seen = slotChecks?.get(id)
    if (!seen) return 'NO_SNAPSHOT'
    if (typeof seen === 'string') return seen
    return seen.ship === ship && seen.master === master ? 'PORT_ITEMS' : 'ITEM_CONFLICT'
  }
  function retireConflictingGear() {
    attachmentConflict = true
    gearQuarantined = true
    homeGear = gear = null
  }
  function corroboratedGear(state, observed) {
    return !!(
      port &&
      !port.refit &&
      delta.stockMatches(port, state) &&
      same(observed, updates.loadedGear(state.info, port.ships, true))
    )
  }
  // Positive contradictions are meaningful even if an unrelated slot field
  // is missing. Incomplete metadata alone is not proof of a contradiction.
  function conflictingAttachments(state, observed) {
    if (!observed) return false
    const ships = asset.indexedRows(state.info?.ships, 2048)
    if (!ships) return false
    const ids = new Set(observed.map((x) => x.id)),
      assigned = new Set()
    for (const ship of ships) {
      const slots = Array.isArray(ship.api_slot) ? ship.api_slot : []
      for (const key of [...slots, ship.api_slot_ex].filter(asset.positive)) {
        if (!ids.has(key) || assigned.has(key)) return true
        assigned.add(key)
      }
    }
    return false
  }
  function recheckGearAttachments(state) {
    if (port && !port.refit && gear && conflictingAttachments(state, gear.rows))
      retireConflictingGear()
  }
  function invalidateGearRead() {
    if (gearDebt) {
      gearDebt.ambiguous = true
      gearQuarantined = true
    }
  }
  function openGear(d) {
    if (!gearDebt) gearDebt = { count: 1, first: d.time, ambiguous: false }
    else {
      gearDebt.ambiguous = true
      gearQuarantined = true
      if (gearDebt.count < 64) gearDebt.count++
      else gearDebt.overflow = true
    }
  }
  function finishGear(d) {
    if (!gearDebt || d.time < gearDebt.first) return false
    const trusted = !gearDebt.ambiguous
    if (!gearDebt.overflow && --gearDebt.count === 0) gearDebt = null
    return trusted
  }
  function expireGearRead() {
    // Bound only the independent wait. A missing reply is not proof of
    // completion: retain its debt and never authorize from timeout alone.
    if (gearRead && clock() - gearRead.opened >= 15000) {
      invalidateGearRead()
      gearRead = null
      homeGear = gear = null
      if (pending?.path === PORT) {
        pending.portGearInvalid = true
        pending.portGear = null
      }
      revision++
    }
  }
  // Session-only membership checkpoint. Never use these rows directly to
  // decide a request. A matched PORT must validate Poi's current copies,
  // their masters and all normal and expansion slots.
  let homeGear = null
  // Expedition-only projection. A full exchange can support recovery. A
  // corroborated activation port is confined to the current monitoring session.
  let expeditionList = null
  // One in-memory handover, scoped to optional expedition checks. Keep the
  // original paired rows and time, never an inventory created from Poi alone.
  let recovery = null
  function attachments(ships) {
    return ships?.map((s) => [s.id, s.master, s.slotnum, s.slots, s.ex])
  }
  function confirmExpeditionPort(state) {
    // First matched port after enabling RV on a logged-in account. The
    // fleet requires the same Poi dictionary through this first port.
    // Never grant inventory, retirement or connection handover authority.
    if (
      gear?.stockOnly &&
      !expeditionList &&
      fullPorts === 1 &&
      stable(state) &&
      !gearDebt &&
      !gearQuarantined &&
      !attachmentConflict &&
      corroboratedGear(state, gear.rows)
    )
      expeditionList = gear
  }
  function checkpoint(state) {
    if (
      !expeditionList ||
      expeditionList.stockOnly ||
      !master ||
      pending ||
      companion ||
      navigation.size ||
      !stable(state) ||
      !fresh(port) ||
      !fresh(expeditionList) ||
      !['PAIRED', 'REVALIDATED'].includes(expeditionGear(state)) ||
      !same(master, masterProjection.inspectStore(state)?.data) ||
      !corroboratedGear(state, expeditionList.rows)
    )
      return null
    return {
      member,
      master,
      list: expeditionList,
      interrupted: clock(),
      slots: attachments(port.ships),
    }
  }
  function resume(saved) {
    if (!member && !port && !pending && !gearDebt && !gearQuarantined && !attachmentConflict)
      recovery = saved && { ...saved, confirmed: false }
  }
  function checkRecovery(state, inventory, masters, ships) {
    if (!recovery) return
    const r = recovery,
      now = clock()
    if (
      blocked ||
      desync ||
      gearDebt ||
      gearRead ||
      gearQuarantined ||
      attachmentConflict ||
      r.member !== id(state?.info?.basic?.api_member_id) ||
      !fresh(r.list, now) ||
      now < r.interrupted ||
      (!r.confirmed && now - r.interrupted > 120000) ||
      !same(r.master, masters) ||
      !same(r.list.rows, inventory) ||
      !same(r.slots, attachments(asset.projectShipFacts(ships)))
    )
      recovery = null
  }
  function recoveredRows(state) {
    if (
      !recovery?.confirmed ||
      !stable(state) ||
      recovery.member !== member ||
      !fresh(port) ||
      !fresh(recovery.list) ||
      gearDebt ||
      gearQuarantined ||
      attachmentConflict ||
      !corroboratedGear(state, recovery.list.rows)
    )
      return null
    return recovery.list.rows
  }
  function expeditionGear(state) {
    if (gearRead || gearDebt || gearQuarantined || attachmentConflict) return 'QUARANTINED'
    if (recoveredRows(state)) return 'RECOVERED'
    if (!member || blocked || desync || !port || port.refit || !gear) return 'UNAVAILABLE'
    if (!gear.stockOnly) return 'PAIRED'
    if (
      !expeditionList ||
      member !== id(state?.info?.basic?.api_member_id) ||
      !fresh(expeditionList) ||
      !same(expeditionList.rows, gear.rows) ||
      !corroboratedGear(state, gear.rows)
    )
      return 'STOCK_ONLY'
    return expeditionList.stockOnly ? 'PORT_MATCHED' : 'REVALIDATED'
  }
  const supplyConflicts = new Set()
  function separateGear(kind, path) {
    expireGearRead()
    return (
      path === GEAR &&
      (gearRead !== null ||
        (kind === 'response' && pending?.path !== GEAR) ||
        (kind === 'request' && (pending?.path === PORT || port?.refit?.op === 'remodeling')))
    )
  }
  // The list may have opened before PORT. Transfer only this exact outstanding
  // read, not a mutation, to the independent pairing before opening PORT.
  function moveGearToSide() {
    if (pending?.path !== GEAR || gearRead !== null || blocked || desync) return false
    gearRead = { time: pending.time, opened: pending.opened, refit: false }
    pending = null
    return true
  }
  const fresh = (x, now = clock()) => x && Number.isFinite(now) && now >= x.observedAt
  function clear() {
    recovery = null
    slotChecks = null
    if (gearRead || pending?.path === GEAR) invalidateGearRead()
    if (pending?.path === PORT && (gearRead || pending.portGear)) {
      pending.portGearInvalid = true
      pending.portGear = null
      homeGear = null
    }
    gearRead = null
    for (const entry of navigation.values()) entry.selector = null
    port = null
    gear = null
    quest = null
    items = null
    detail = null
    revision++
  }
  function reset() {
    expeditionList = null
    invalidateGearRead()
    homeGear = null
    supplyConflicts.clear()
    navigation.clear()
    clear()
    master = null
    member = null
    pending = companion = null
    lastTime = -1
    blocked = false
    desync = false
    initialMaster = true
    fullPorts = 0
  }
  function fail() {
    expeditionList = null
    homeGear = null
    navigation.clear()
    clear()
    master = null
    pending = companion = null
    desync = true
  }
  function accountFailure() {
    fail()
    member = null
    blocked = true
  }
  function observeAccount(state, body, bind = false) {
    const redux = id(state?.info?.basic?.api_member_id),
      raw = body === undefined ? undefined : id(body?.api_basic?.api_member_id)
    if ((member && redux && redux !== member) || (member && raw && raw !== member)) {
      accountFailure()
      return false
    }
    if (!redux || (raw !== undefined && raw !== redux)) return false
    if (!member && bind && raw === redux) member = redux
    return !!member && member === redux && !blocked
  }
  function request(d, released = null, overlap = false, unrecognized = false) {
    expireGearRead()
    // Any mutation other than a resupply or dispatch retires the handover.
    // A new inventory exchange always has to qualify on its own.
    if (
      recovery &&
      !reads.has(d?.path) &&
      d?.path !== PORT &&
      !(recovery.confirmed && [delta.CHARGE, DISPATCH].includes(d?.path))
    )
      recovery = null
    if ([PORT, GEAR, REQUIRE].includes(d?.path)) slotChecks = null
    if (
      [GEAR, REQUIRE, MASTER].includes(d?.path) ||
      (expeditionList?.stockOnly &&
        !reads.has(d?.path) &&
        ![PORT, delta.CHARGE, DISPATCH].includes(d?.path))
    )
      expeditionList = null
    if (separateGear('request', d?.path)) {
      if (valid(d)) openGear(d)
      if (!valid(d) || gearRead !== null || blocked || desync || d.time < lastTime) {
        fail()
        return false
      }
      gearRead = { time: d.time, opened: clock(), refit: port?.refit?.op === 'remodeling' }
      if (pending?.portGear) pending.portGear = null
      gear = null
      quest = null
      detail = null
      revision++
      return true
    }
    if (reads.has(d?.path)) {
      if (!valid(d) || blocked || desync) {
        fail()
        return false
      }
      const entry = navigation.get(d.path)
      if (entry) {
        entry.count++
        entry.first = Math.min(entry.first, d.time)
        entry.beforePort = false
        entry.selector = null // no request IDs to disambiguate two matching pages
      } else {
        const selector =
          !pending && extra.paths.has(d.path) ? extra.selector(d.path, d.body, true) : null
        navigation.set(d.path, { count: 1, first: d.time, selector })
      }
      if (d.path === extra.QUEST) {
        quest = null
        revision++
      }
      if (d.path === extra.ITEMS) {
        items = null
        revision++
      }
      // A material counter read cannot change a recipe. A new list can.
      if (d.path === '/kcsapi/api_req_kousyou/remodel_slotlist') detail = null
      return true
    }
    // Only the fleet monitor can qualify a result/deck overlap for its
    // current sortie visit. All other concurrent mutations retain the reset.
    if (overlap && pending && !companion && !blocked && !desync) {
      companion = pending
      pending = null
    } else if (blocked || desync || pending) reset()
    if (!valid(d)) {
      fail()
      return false
    }
    if (d.time < lastTime || pending) {
      fail()
      return false
    }
    // Do not join an earlier page or consumable list to a new inventory.
    for (const entry of navigation.values()) {
      entry.selector = null
      entry.beforePort = d.path === PORT
    }
    lastTime = d.time
    if (d.path === GEAR) openGear(d)
    pending = {
      path: d.path,
      time: d.time,
      opened: clock(),
      delta: delta.paths.has(d.path) ? delta.decode(d.path, d.body, true) : null,
      selector: extra.paths.has(d.path) ? extra.selector(d.path, d.body, true) : null,
    }
    initialMaster = false
    // A read cannot cross an unrelated mutation. Ordinary lists may overlap
    // PORT, while the remodel-specific list may overlap only its own ship3.
    if (gearRead !== null && d.path !== (gearRead.refit ? delta.SHIP3 : PORT)) {
      invalidateGearRead()
      gearRead = null
      homeGear = gear = null
    }
    if (port?.refit && ![delta.SHIP3, GEAR, REQUIRE].includes(d.path)) clear()
    pending.inventory = updates.begin(d, released, port, gear)
    // A completed, otherwise unmodeled exchange may keep the already bound
    // Redux inventory when its membership and fleet identity still agree.
    // Never establish a first baseline, restore a refit, or retire selections.
    if (
      (unrecognized || routine.has(d.path) || startupPaths.has(d.path)) &&
      !pending.inventory &&
      port &&
      !port.refit
    )
      pending.fallback = { port, gear, master }
    detail = null
    if (d.path === MASTER) {
      homeGear = null
      clear()
      master = null
    } else if (d.path === PORT) {
      port = null
      quest = null
      revision++
    } else if (d.path === REQUIRE) {
      gear = null
      items = null
      quest = null
      revision++
    } else if (d.path === GEAR) {
      quest = null
      gear = null
      revision++
    } else if (d.path === extra.DETAIL) {
      items = null
      revision++
    } else if (
      d.path === extra.CLAIM ||
      d.path === '/kcsapi/api_req_quest/start' ||
      d.path === '/kcsapi/api_req_quest/stop'
    ) {
      // Changing the active quests invalidates quest data, not the equipment
      // list. Reconcile both indexes against Poi on the paired reply. No
      // quest response by itself can retire a selected copy.
      quest = null
      items = null
      revision++
    } else if (d.path === DISPATCH) {
      // The request alone neither changes ship supplies nor proves departure.
      // Poi supplies fleet status through its deck reducer.
      quest = null
      items = null
      revision++
    } else if (delta.paths.has(d.path)) {
      quest = null
      if (d.path === delta.CHARGE || d.path === delta.CHANGE) {
        quest = null
        items = null
      }
      if (pending.delta?.op) {
        quest = null
        items = null
      }
      if (pending.delta?.op === 'remodeling') homeGear = gear = null
      if (!pending.delta || !fresh(port)) clear()
    } else {
      quest = null
      items = null
      if (
        !['/kcsapi/api_req_kousyou/destroyitem2', '/kcsapi/api_req_kousyou/remodel_slot'].includes(
          d.path
        )
      )
        port = null
      if (d.path !== '/kcsapi/api_req_map/start') gear = null
      revision++
    }
    return true
  }
  // Outside a mutation or incomplete refresh, consume Poi's current status
  // for the same account and copies. Never use it to retire a saved copy.
  function stable(state) {
    return (
      member &&
      member === id(state?.info?.basic?.api_member_id) &&
      !blocked &&
      !desync &&
      gearRead === null &&
      !port?.refit &&
      (!pending || pending.path === DISPATCH) &&
      (!navigation.size || (navigation.size === 1 && navigation.has(DECK)))
    )
  }
  function reconcile(state) {
    const info = state?.info
    const ships = asset.indexedRows(info?.ships, 2048),
      equipment = rows(info?.equips)
    const active = info?.quests?.activeQuests
    const masters = masterProjection.inspectStore(state)
    // Check IDs before discarding keys, even on non-producing reads.
    if (
      !masters ||
      (info?.ships != null && !ships) ||
      (info?.equips != null && !equipment) ||
      extra.itemCacheKind(info?.useitems) === 'INVALID' ||
      (active != null &&
        (typeof active !== 'object' ||
          Array.isArray(active) ||
          Object.entries(active).some(
            ([k, v]) => !asset.positive(v?.detail?.api_no) || String(v.detail.api_no) !== k
          )))
    ) {
      expeditionList = null
      clear()
      master = null
      return false
    }
    if (master && !same(master, masters.data)) {
      homeGear = null
      clear()
    }
    master = masters.data
    const inventory = asset.gearFrom(equipment)
    checkRecovery(state, inventory, masters.data, ships)
    // A temporary removal or reassignment is a contradiction even if the
    // original values reappear before the player clicks Sortie.
    if (slotChecks) {
      // Also reject an extra copy on a different ship or expansion slot.
      for (const row of ships ?? []) {
        const slots = Array.isArray(row.api_slot) ? row.api_slot : []
        for (let index = -1; index < slots.length; index++) {
          const id = index === -1 ? row.api_slot_ex : slots[index]
          const seen = slotChecks.get(id)
          if (
            seen &&
            typeof seen !== 'string' &&
            (seen.ship !== row.api_id || seen.index !== index)
          )
            slotChecks.set(id, 'ITEM_CONFLICT')
        }
      }
      for (const [id, seen] of slotChecks) {
        if (typeof seen === 'string') continue
        const item = info.equips?.[id],
          ship = info.ships?.[seen.ship]
        const attached = seen.index === -1 ? ship?.api_slot_ex : ship?.api_slot?.[seen.index]
        if (item?.api_id !== id) slotChecks.set(id, 'MISSING_ITEM')
        else if (attached !== id || item.api_slotitem_id !== seen.master)
          slotChecks.set(id, 'ITEM_CONFLICT')
      }
    }
    // A completed list waiting for its own PORT must remain identical; an
    // observed contradiction cannot be laundered by restoring an old value.
    if (pending?.portGear && !same(pending.portGear.rows, inventory)) {
      pending.portGear = null
      pending.portGearInvalid = true
      homeGear = null
    }
    const unchanged = gear && same(gear.rows, inventory)
    // A changed list must not recover authority just by reverting before PORT.
    if (
      expeditionList &&
      (!homeGear ||
        gearQuarantined ||
        attachmentConflict ||
        member !== id(info?.basic?.api_member_id) ||
        (!unchanged && !same(expeditionList.rows, inventory)))
    )
      expeditionList = null
    if (gear && !unchanged) {
      gear = stable(state) && sameCopies(gear.rows, inventory) ? { ...gear, rows: inventory } : null
      detail = null
      revision++
    }
    if (quest && !extra.matchesQuest(quest.rows, state)) {
      quest = null
      revision++
    }
    if (items && !same(items.rows, extra.stockItemRows(state))) {
      items = null
      revision++
    }
    return masters
  }
  function matchExtra(d, state, paired, now) {
    const observed = extra.selector(d.path, d.postBody, false)
    if (!paired?.selector || !same(paired.selector, observed)) return false
    if (d.path === extra.QUEST) {
      const q = extra.questRows(d.body)
      quest =
        q && extra.matchesQuest(q, state)
          ? {
              rows: q,
              observedAt: now,
              portTime: port?.portTime,
              gearTime: gear?.gearTime,
              context: 'PAIRED_STOCK_QUESTLIST',
              commit: 'MATCH',
            }
          : null
      return !!quest
    }
    if (d.path === extra.ITEMS) {
      const a = extra.itemRows(d.body),
        b = extra.stockItemRows(state)
      items = same(a, b) ? { rows: a, observedAt: now } : null
      // A valid response paired with a still-partial cache leaves only
      // consumable evidence unavailable.
      return !!items || (!!a && extra.itemCacheKind(state.info?.useitems) === 'PARTIAL')
    }
    if (d.path === extra.DETAIL) {
      const payload = extra.detailPayload(d.body)
      if (
        !fresh(port, now) ||
        !fresh(gear, now) ||
        !delta.stockMatches(port, state) ||
        !same(gear.rows, asset.gearFrom(rows(state.info?.equips))) ||
        !gear.rows.some((x) => x.id === observed.targetId) ||
        !payload
      )
        return false
      detail = { ...observed, payload, observedAt: now, context: 'PAIRED_STOCK_DETAIL' }
      return true
    }
  }
  function acceptGear(body, state, now, overlapping = false) {
    const a = asset.gearFrom(body),
      b = asset.gearFrom(rows(state.info?.equips))
    const matched = same(a, b),
      corroborated = matched && corroboratedGear(state, a)
    // The remodel list can arrive before its matching ship3. Keep the
    // existing staged refit workflow; never retire settings during refit.
    if (
      !port?.refit &&
      ((matched && !corroborated && conflictingAttachments(state, a)) ||
        ((overlapping || attachmentConflict) && !corroborated))
    ) {
      retireConflictingGear()
      return false
    }
    homeGear = gear = matched ? { rows: a, gearTime: revision, observedAt: now } : null
    if (corroborated) attachmentConflict = false
    if (gear && !attachmentConflict) gearQuarantined = false
    expeditionList = gear && !port?.refit && !gearQuarantined ? gear : null
    return !!gear
  }
  function response(d, state, warm = false, untrusted = false, maskingDeparture = null) {
    expireGearRead()
    if (d?.path === GEAR && valid(d) && !finishGear(d)) {
      // Ambiguous/unmatched responses may finish a current slot, but cannot
      // supply inventory or prune preferences. Preserve unrelated exchanges.
      if (gearRead && d.time >= gearRead.time) gearRead = null
      if (pending?.path === GEAR && d.time >= pending.time) pending = null
      if (pending?.path === PORT) {
        pending.portGear = null
        pending.portGearInvalid = true
      }
      gearQuarantined = true
      homeGear = gear = quest = detail = null
      revision++
      return false
    }
    if (blocked || desync) return false
    if (!valid(d)) {
      fail()
      return false
    }
    if (separateGear('response', d.path)) {
      if (!gearRead || d.time < gearRead.time) {
        fail()
        return false
      }
      gearRead = null
      revision++
      if (!reconcile(state)) {
        if (pending?.path === PORT) {
          pending.portGearInvalid = true
          homeGear = null
        }
        return false
      }
      if (pending?.path === PORT) {
        // Do not publish or prune copies before the paired PORT binds the
        // account. Retain only the fully matching, read-time projection.
        const account = id(state?.info?.basic?.api_member_id),
          a = asset.gearFrom(d.body),
          b = asset.gearFrom(rows(state.info?.equips))
        if (!account || (member && !observeAccount(state, undefined)) || !same(a, b)) {
          if (pending?.path === PORT) {
            pending.portGear = null
            pending.portGearInvalid = true
          }
          homeGear = null
          return false
        }
        pending.portGearInvalid = false
        pending.portGear = { member: account, rows: a, gearTime: revision, observedAt: clock() }
        return true
      }
      if (!observeAccount(state, undefined)) return false
      return acceptGear(d.body, state, clock(), true)
    }
    if (reads.has(d.path)) {
      const entry = navigation.get(d.path)
      // Late reads cannot supply evidence after a superseding PORT.
      // A real change in Poi still invalidates the old facts.
      if (!entry) {
        observeStock(state)
        return false
      }
      if (d.time < entry.first) {
        fail()
        return false
      }
      if (--entry.count === 0) navigation.delete(d.path)
      // Redux may already contain a completed repair or a different deck.
      // Recheck every projection. Never renew PORT or infer removal here.
      observeStock(state)
      if (!observeAccount(state, undefined)) return false
      if (extra.paths.has(d.path)) return matchExtra(d, state, entry, clock())
      if (
        port &&
        d.path === fleet.CHART &&
        fleet.chartShapeFailure(d.body, port.projection.decks.length)
      ) {
        clear()
        return false
      }
      return true
    }
    // Stock game.start can reset immediately before start2 response, losing the
    // earlier request event. Only the master projection has this narrow exception.
    const startup = d.path === MASTER && initialMaster && !pending
    if (companion?.path === d.path) [pending, companion] = [companion, pending]
    if (
      d.time < lastTime ||
      (!startup && (!pending || pending.path !== d.path || d.time < pending.time))
    ) {
      fail()
      return false
    }
    const paired = pending
    lastTime = d.time
    pending = companion
    companion = null
    initialMaster = false
    revision++
    if (untrusted) {
      homeGear = null
      clear()
      return false
    }
    const checked = reconcile(state)
    if (!checked) return false
    if (d.path === MASTER) {
      const a = masterProjection.fromBody(d.body),
        b = checked.data
      master = same(a, b) ? a : null
      return !!master
    }
    // Only the separate masking observer may bind to a paired, corroborated
    // sortie start. No PORT, inventory or request-verification evidence is created.
    if (
      !member &&
      !blocked &&
      !desync &&
      maskingDeparture &&
      paired?.path === '/kcsapi/api_req_map/start' &&
      maskingDeparture === id(state.info?.basic?.api_member_id)
    )
      member = maskingDeparture
    const now = clock()
    if (d.path === PORT || d.path === REQUIRE) {
      if (!observeAccount(state, d.body, true)) {
        clear()
        return false
      }
    } else if (!observeAccount(state, undefined)) {
      clear()
      return false
    }
    if (paired?.inventory) {
      const updated = updates.commit(paired.inventory, d, state, revision)
      port = updated.port ?? null
      homeGear = gear = updated.gear ?? null
      recheckGearAttachments(state)
      return !!(port || gear)
    }
    if (paired?.fallback) {
      if (d.body?.api_result != null && d.body.api_result !== 1) return false
      const prior = paired.fallback.port,
        previousGear = paired.fallback.gear
      const ships = asset.projectShipFacts(rows(state.info?.ships))
      const projection = fleet.projectFleetFacts(state.info?.fleets, rows(state.info?.ships))
      const active = state.sortie?.sortieStatus
      const sameDecks =
        projection &&
        projection.decks.length === prior.projection.decks.length &&
        projection.decks.every(
          (d, i) =>
            d.id === prior.projection.decks[i].id && same(d.slots, prior.projection.decks[i].slots)
        )
      if (
        same(paired.fallback.master, master) &&
        state.sortie?.sortieMapId === 0 &&
        state.sortie.currentNode == null &&
        Array.isArray(active) &&
        active.length === 4 &&
        active.every((x) => x === false) &&
        state.sortie.combinedFlag === prior.flag &&
        sameDecks &&
        sameCopies(prior.ships, ships)
      ) {
        // Re-use the verified roster; never extend the age or infer ownership.
        // A changed ship fact is accepted only from the current Poi cache.
        const mode =
          prior.flag !== 0
            ? prior.mode
            : fleet.rosterMode(
                {
                  value: prior.flag,
                  omitted: !['explicit', 'explicitUnconfirmed'].includes(prior.mode),
                },
                projection
              )
        port = {
          ...prior,
          ships,
          projection,
          mode,
          normalFleet: mode === 'explicit' ? true : null,
          ordinaryPort: fleet.inferredMode(mode),
        }
        const loaded =
          previousGear &&
          !gearQuarantined &&
          !attachmentConflict &&
          !gearDebt &&
          updates.loadedGear(state.info, ships, previousGear.rows.length === 0)
        if (loaded && sameCopies(previousGear.rows, loaded))
          gear = { ...previousGear, rows: loaded }
        else if (previousGear && conflictingAttachments(state, previousGear.rows))
          retireConflictingGear()
        recheckGearAttachments(state)
      }
      return true
    }
    if (d.path === DISPATCH) observeStock(state)
    if (port && !delta.paths.has(d.path) && !delta.stockMatches(port, state)) {
      clear()
      return false
    }
    if (d.path === PORT) {
      const a = fleet.projectFleetFacts(d.body?.api_deck_port, d.body?.api_ship),
        b = fleet.projectFleetFacts(state.info?.fleets, rows(state.info?.ships))
      const c = asset.projectShipFacts(d.body?.api_ship),
        e = asset.projectShipFacts(rows(state.info?.ships))
      const matched = same(a, b) && same(c, e)
      const mode = matched ? fleet.portMode(d.body, state, a) : null
      if (!matched && (gearRead || paired?.portGear || paired?.portGearInvalid))
        retireConflictingGear()
      if (mode === 'stockConflict' || mode === 'invalid') {
        if (gearRead || paired?.portGear || paired?.portGearInvalid) retireConflictingGear()
        clear()
        return false
      }
      port = matched
        ? {
            projection: a,
            ships: c,
            flag: fleet.observedFlag(d.body).value,
            normalFleet: mode === 'explicit' ? true : null,
            ordinaryPort: fleet.inferredMode(mode),
            mode,
            portTime: revision,
            observedAt: now,
          }
        : null
      if (recovery) {
        if (
          port &&
          member === recovery.member &&
          same(recovery.slots, attachments(port.ships)) &&
          corroboratedGear(state, recovery.list.rows)
        )
          recovery.confirmed = true
        else recovery = null
      }
      if (port) {
        if (paired?.portGear) {
          const a = paired.portGear,
            b = asset.gearFrom(rows(state.info?.equips))
          if (
            a.member === member &&
            same(a.rows, b) &&
            same(a.rows, updates.loadedGear(state.info, port.ships, true))
          ) {
            attachmentConflict = false
            gearQuarantined = false
            gear = {
              rows: a.rows,
              gearTime: a.gearTime,
              observedAt: a.observedAt,
              matchedPort: revision,
            }
            expeditionList = gear
          } else {
            retireConflictingGear()
            paired.portGearInvalid = true
          }
        }
        recheckGearAttachments(state)
        if (
          !gear &&
          gearRead === null &&
          !gearQuarantined &&
          !paired?.portGearInvalid &&
          (warm || homeGear)
        ) {
          const loaded = updates.loadedGear(state.info, port.ships, homeGear?.rows.length === 0)
          if (loaded && (!homeGear || sameCopies(homeGear.rows, loaded))) {
            // A login dictionary can support checks but cannot retire saved IDs.
            gear = {
              rows: loaded,
              observedAt: now,
              gearTime: revision,
              stockOnly: homeGear?.stockOnly ?? true,
            }
          }
        }
        if (gear) homeGear = gear
        else if (
          !gearRead &&
          !gearDebt &&
          !gearQuarantined &&
          !attachmentConflict &&
          !paired?.portGearInvalid
        )
          slotChecks = captureSlots(state.info)
        // A missed passive reply must not block the next complete home port.
        // Reads opened during this refresh still have to finish.
        for (const [path, entry] of navigation) if (entry.beforePort) navigation.delete(path)
        supplyConflicts.clear()
        fullPorts++
      }
      return !!port
    }
    if (d.path === REQUIRE || d.path === GEAR) {
      acceptGear(d.path === REQUIRE ? d.body?.api_slot_item : d.body, state, now)
      if (d.path === REQUIRE) {
        const x = extra.itemRows(d.body?.api_useitem),
          y = extra.stockItemRows(state)
        items = same(x, y) ? { rows: x, observedAt: now } : null
      }
      return !!gear
    }
    if (d.path === extra.DETAIL) return matchExtra(d, state, paired, now)
    if (delta.paths.has(d.path)) {
      const observed = delta.decode(d.path, d.postBody, false)
      const matched = paired?.delta && same(paired.delta, observed)
      const next =
        matched && fresh(port, now) ? delta.apply(d.path, observed, d.body, port, state) : null
      // A shortage can be assessed from Poi even when an unrelated refresh
      // has retired the full inventory. Never promote this to a full PORT.
      if (d.path === delta.CHARGE) {
        const confirmed = matched && (next || delta.chargeRows(observed, d.body, state))
        if (confirmed) {
          for (const id of observed.ids) supplyConflicts.delete(id)
        } else {
          const reply = Array.isArray(d.body?.api_ship)
            ? d.body.api_ship.map((x) => x?.api_id).filter(asset.positive)
            : []
          const ids = [...(paired?.delta?.ids ?? []), ...(observed?.ids ?? []), ...reply]
          for (const id of ids.length ? ids : [null]) supplyConflicts.add(id)
        }
      }
      if (
        next &&
        delta.stockMatches(next, state) &&
        (!paired.candidate || delta.stockMatches(paired.candidate, state))
      ) {
        // A slot change cannot change equipment ownership. A remodel can
        // grant new equipment, so it waits for its own slot_item response.
        const preserve = d.path === delta.CHARGE || paired.delta.op || port.refit
        const remodel = port.refit?.op === 'remodeling' ? port.refit.id : null
        port = { ...next, portTime: revision, ordinaryPort: !!preserve && port.ordinaryPort }
        if (remodel) {
          port.remodeled = remodel
          if (gear && !port.refit) {
            if (corroboratedGear(state, gear.rows)) {
              attachmentConflict = false
              gearQuarantined = false
            } else if (attachmentConflict || conflictingAttachments(state, gear.rows))
              retireConflictingGear()
          }
        } else {
          delete port.remodeled
          recheckGearAttachments(state)
        }
        return true
      }
      clear()
      return false
    }
    return true
  }
  function observeStock(state) {
    if (!reconcile(state)) return
    if (member && id(state?.info?.basic?.api_member_id) !== member) {
      clear()
      return
    }
    if (!port) return
    if (state?.sortie?.combinedFlag !== port.flag) {
      clear()
      return
    }
    if (pending && delta.paths.has(pending.path)) {
      // Permit one new projection awaiting the paired delta. It must be the
      // actual commit. Restoration or another change retires the original PORT.
      if (pending.candidate) {
        if (!delta.stockMatches(pending.candidate, state)) clear()
        return
      }
      if (delta.stockMatches(port, state)) return
      const ships = rows(state.info?.ships)
      const projection = fleet.projectFleetFacts(state.info?.fleets, ships),
        facts = asset.projectShipFacts(ships)
      if (!projection || !facts) {
        clear()
        return
      }
      pending.candidate = { projection, ships: facts, flag: port.flag }
      return
    }
    if (delta.stockMatches(port, state)) return
    if (stable(state)) {
      const rows = asset.indexedRows(state.info?.ships, 2048)
      const ships = asset.projectShipFacts(rows)
      const projection = fleet.projectFleetFacts(state.info?.fleets, rows)
      const sameDecks =
        projection &&
        projection.decks.length === port.projection.decks.length &&
        projection.decks.every(
          (d, i) =>
            d.id === port.projection.decks[i].id && same(d.slots, port.projection.decks[i].slots)
        )
      if (sameDecks && sameCopies(port.ships, ships)) {
        // Preserve the original PORT age and combined-mode evidence. Re-evaluate
        // inferred mode when a deck leaves or returns. Do not invent a mission.
        const mode =
          port.flag !== 0
            ? port.mode
            : fleet.rosterMode(
                {
                  value: port.flag,
                  omitted: !['explicit', 'explicitUnconfirmed'].includes(port.mode),
                },
                projection
              )
        port = {
          ...port,
          ships,
          projection,
          mode,
          normalFleet: mode === 'explicit' ? true : null,
          ordinaryPort: fleet.inferredMode(mode),
        }
        recheckGearAttachments(state)
        detail = null
        revision++
        return
      }
    }
    clear()
  }
  function read(state, retirement = false) {
    observeStock(state)
    if (!observeAccount(state, undefined) || blocked || desync || pending)
      return { contextReady: false, commit: 'UNAVAILABLE', assets: {} }
    const now = clock()
    const p = !port?.refit && fresh(port, now) ? port : null,
      g = !attachmentConflict && fresh(gear, now) ? gear : null
    const q = !g?.stockOnly && fresh(quest, now) ? quest : null,
      i = fresh(items, now) ? items : null,
      d = p && g && fresh(detail, now) ? detail : null
    return {
      contextReady: true,
      supplyConflicts: [...supplyConflicts],
      mode: p?.mode,
      flag: p?.flag,
      commit: p ? 'MATCH' : 'UNAVAILABLE',
      projection: p?.projection ?? null,
      normalFleet: p?.normalFleet ?? null,
      ordinaryPort: p?.ordinaryPort === true,
      assets: {
        master,
        port: p?.ships ?? null,
        gear: g?.rows ?? null,
        fleet: p?.projection ?? null,
        fleetEvidence: p ? { observedAt: p.observedAt, portTime: p.portTime } : null,
        gearEvidence: g && !g.stockOnly ? { observedAt: g.observedAt, gearTime: g.gearTime } : null,
        gearRetirement: !!(retirement && g && !g.stockOnly && corroboratedGear(state, g.rows)),
        detail: d,
        quest: q ? { ...q, rows: q.rows.filter((x) => x.state >= 2) } : null,
        items: i,
      },
    }
  }
  function status() {
    expireGearRead()
    return {
      revision,
      reading: navigation.size > 0 || gearRead !== null,
      // Material counts and repair-dock listings do not establish or change
      // the participating fleet's matched battle result.
      advanceReading:
        gearRead !== null ||
        navigation.size >
          Number(navigation.has('/kcsapi/api_get_member/material')) +
            Number(navigation.has('/kcsapi/api_get_member/ndock')),
      account: blocked ? 'MISMATCH' : member ? 'BOUND' : 'UNBOUND',
      synchronized: !blocked && !desync,
      master: !!master,
      port: !!port && !port.refit,
      refitting: !!port?.refit || gearRead?.refit === true,
      remodeled: port?.remodeled,
      gear: !!gear && !attachmentConflict,
      portGear: !!port && !!gear && !attachmentConflict && gear.matchedPort === port.portTime,
      fullPorts,
    }
  }
  return Object.freeze({
    reset,
    retire: clear,
    error: fail,
    request,
    response,
    read,
    status,
    observeStock,
    separateGear,
    moveGearToSide,
    checkSlot,
    confirmExpeditionPort,
    expeditionGear,
    checkpoint,
    resume,
    recoveredRows,
  })
}
module.exports = Object.freeze({
  createRuntimeState,
  PORT,
  REQUIRE,
  GEAR,
  MASTER,
  readPaths: Object.freeze([...reads]),
  passiveAdvanceRead: (path) =>
    path === '/kcsapi/api_get_member/material' || path === '/kcsapi/api_get_member/ndock',
  startupPath: (path) => startupPaths.has(path),
  observedEndpoint: (path) => observedEndpoints.has(path),
  recognized: (path) =>
    startupPaths.has(path) ||
    reads.has(path) ||
    routine.has(path) ||
    delta.paths.has(path) ||
    extra.paths.has(path) ||
    [
      PORT,
      REQUIRE,
      GEAR,
      MASTER,
      DISPATCH,
      extra.CLAIM,
      '/kcsapi/api_req_quest/start',
      '/kcsapi/api_req_quest/stop',
      '/kcsapi/api_req_kousyou/getship',
      '/kcsapi/api_req_kousyou/createitem',
      '/kcsapi/api_req_kousyou/createship',
      '/kcsapi/api_req_kousyou/createship_speedchange',
      '/kcsapi/api_req_hensei/lock',
      '/kcsapi/api_req_kaisou/lock',
    ].includes(path),
})
