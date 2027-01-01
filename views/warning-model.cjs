'use strict'
const L = require('../locale.cjs'),
  { t } = L
// Presentation only: never decides, changes, retries or sends a game request.
const { attachments } = require('../rules/disposal-rules.cjs')
const { instanceLabel, lookup } = require('../engine/master-data.cjs')
const I = require('../bridge/request-interpreter.cjs')
const { compareShipCopies } = require('./selector-catalog.cjs')
const titles = {
  [I.START]: 'Sortie warning',
  [I.GEAR_ACTION]: 'Equipment scrapping warning',
  [I.SHIP_ACTION]: 'Ship dismantling warning',
  [I.MOD_ACTION]: 'Modernization warning',
  [I.IMP_ACTION]: 'Equipment improvement warning',
  [I.ITEM_ACTION]: 'Item use warning',
  [I.EXP_ACTION]: 'Expedition warning',
}
const itemName = (id) =>
  id === 98 ? t('Sea-colored Ribbon (海色リボン)') : t('White Tasuki (白たすき)')
const uncertainMaterials =
  'RV can’t tell which items could be consumed or scrapped. Check your materials before continuing.'
const clean = (s) =>
  String(s ?? '')
    .replace(/\s*\([SE]\d+\)/g, '')
    .replace(/\bItem#\d+\s*/g, '')
    .replace(/\s*#(?:\d+|\?)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
function readinessMessage(x, state) {
  const values = { ...x.values }
  if (
    x.key ===
    'Expedition {mission}: {provider} estimates Great Success at {actual}% (target {required}%).'
  ) {
    const formatter = new Intl.NumberFormat(L.language(), { maximumFractionDigits: 1 })
    // The rule compares the unrounded value. A rounded-up below-target result
    // must not look equal to the target in the warning.
    values.actual =
      Math.round(values.actual * 10) / 10 >= values.required
        ? '<' + formatter.format(values.required)
        : formatter.format(values.actual)
    values.required = formatter.format(values.required)
  }
  if (/^#\d+$/.test(values.ship ?? '')) {
    const id = Number(values.ship.slice(1))
    const name = clean(instanceLabel(state, 'ships', id)) || t('Ship')
    const decks = state?.projection?.decks ?? state?.assets?.fleet?.decks ?? []
    const positions = decks.flatMap((d) =>
      (d.slots ?? []).flatMap((x, i) => (x === id ? [{ fleet: d.id, slot: i + 1 }] : []))
    )
    values.ship =
      positions.length === 1
        ? t('Fleet {fleet}, slot {slot} - {ship}', { ...positions[0], ship: name })
        : name
  }
  return t(x.key, values)
}
const strings = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : [])
const strip = (s) => String(s ?? '').replace(/^[A-Z][A-Z0-9_]*:\s*/, '')
function notices(assessment) {
  if (Array.isArray(assessment.presentationNotices)) return assessment.presentationNotices
  // Some assessments provide only a summary; retain conservative presentation in that case.
  return String(assessment.summary ?? '')
    .split(' | ')
    .filter((s) => !/^Other enabled rules:|No objection/i.test(s))
    .map((s) => {
      const m = s.match(/^([A-Z][A-Z0-9_]*):/)
      return {
        ruleId: m?.[1] ?? '',
        status: assessment.status,
        summary: s,
        severe: [],
        uncertain: [],
      }
    })
}
// Only display a uniquely corroborated, current Fleet 1 flagship. The caller
// supplies the same observation used for assessment; never infer the recipient
// from an assessment string, request body, or cached name.
function currentSecretary(state) {
  const a = state?.assets,
    at = a?.fleetEvidence?.observedAt,
    now = performance.now(),
    decks = a?.fleet?.decks,
    ships = a?.port,
    master = a?.master?.ships
  if (
    state?.contextReady !== true ||
    state.commit !== 'MATCH' ||
    !Number.isFinite(at) ||
    at > now ||
    !Array.isArray(decks) ||
    !Array.isArray(ships) ||
    !Array.isArray(master)
  )
    return null
  const fleets = decks.filter((d) => d?.id === 1),
    slots = fleets[0]?.slots,
    id = slots?.[0]
  if (
    fleets.length !== 1 ||
    !Array.isArray(slots) ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    decks.some((d) => !Array.isArray(d?.slots)) ||
    decks.flatMap((d) => d.slots).filter((x) => x === id).length !== 1
  )
    return null
  const owned = ships.filter((s) => s?.id === id),
    ship = owned[0]
  if (
    owned.length !== 1 ||
    !Number.isSafeInteger(ship.master) ||
    ship.master <= 0 ||
    !Number.isSafeInteger(ship.lv) ||
    ship.lv < 1 ||
    ship.lv > 999
  )
    return null
  const models = master.filter((m) => m?.id === ship.master),
    name = models[0]?.name
  if (
    models.length !== 1 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 100 ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
    return null
  return { name, level: ship.lv }
}
// Display every requested instance in order. The warning reasons below
// remain independent of the selection. Never reconstruct a ship from saved IDs.
function selectedShips(a, state, policy) {
  if (![I.SHIP_ACTION, I.MOD_ACTION].includes(a.action)) return null
  const rows = state?.commit === 'MATCH' ? state.assets?.port : null
  const by = new Map((rows ?? []).map((s) => [s.id, s]))
  if (by.size !== rows?.length) by.clear()
  // Keep request order. Number identical materials by the same complete
  // form inventory as Settings, including copies hidden by its lock filter.
  const selected = a.ids.map((id) => by.get(id)).filter(Boolean)
  const copyNumber = new Map()
  for (const row of selected) {
    if (!selected.some((x) => x.id !== row.id && x.master === row.master && x.lv === row.lv))
      continue
    const copies = rows.filter((x) => x.master === row.master).sort(compareShipCopies)
    copyNumber.set(row.id, copies.findIndex((x) => x.id === row.id) + 1)
  }
  const label = (id, material) => {
    const s = by.get(id),
      name = lookup(state, 'ships', s?.master)?.name
    const level = Number.isInteger(s?.lv) && s.lv > 0 && s.lv <= 999 ? s.lv : null
    const exact =
      material &&
      policy?.shipProtection &&
      policy.shipCopies?.some((c) => c.id === id && c.master === s?.master)
    const copy = copyNumber.has(id) ? t('Copy {index}', { index: copyNumber.get(id) }) : null
    const ship = name || t('Unidentified ship')
    const text =
      copy && level
        ? t('{copy} · {ship} Lv. {level}', { copy, ship, level })
        : (copy ? copy + ' · ' : '') + ship + (level ? ' Lv. ' + level : '')
    return exact ? t('{ship} (marked to keep)', { ship: text }) : text
  }
  const selection = {
    recipient: a.action === I.MOD_ACTION ? label(a.targetId, false) : null,
    ships: a.ids.map((id) => label(id, true)),
  }
  // Report disposition even when no equipment rule triggered this dialog.
  // Never include the recipient's gear. Keep one entry per occupied slot.
  if (a.discard !== 'DISCARD') return selection
  const gear = new Map((state.assets?.gear ?? []).map((row) => [row.id, row]))
  const loadouts = []
  let missing = false
  for (const id of a.ids) {
    const ship = by.get(id),
      ids = attachments(ship)
    if (!ids || (!ids.length && ship.lockedEquip === 1)) {
      missing = true
      continue
    }
    if (!ids.length) continue
    const items = ids.map((item) => {
      const row = gear.get(item),
        name = lookup(state, 'gear', row?.master)?.name
      const equipment =
        (name || t('Unidentified equipment')) + (row?.stars > 0 ? ' ★' + row.stars : '')
      return ship.ex === item ? t('{equipment} (extra slot)', { equipment }) : equipment
    })
    loadouts.push(
      t('{ship} — {equipment}', { ship: label(id, false), equipment: items.join(', ') })
    )
  }
  if (loadouts.length || missing) {
    selection.gearTitle = loadouts.length
      ? t('Equipped items will also be scrapped')
      : t('You chose to scrap equipped items')
    if (missing)
      loadouts.push(
        loadouts.length
          ? t('RV couldn’t verify some equipment slots.')
          : t('RV couldn’t verify some equipment slots. Any equipped items will also be scrapped.')
      )
    selection.loadouts = loadouts
  } else if (a.action === I.SHIP_ACTION) selection.gearTitle = t('No equipment attached.')
  return selection
}
function equipmentConcern(a, state) {
  const by = new Map((state?.assets?.port ?? []).map((s) => [s.id, s]))
  const linked = []
  for (const id of a.ids) {
    const ship = by.get(id),
      ids = attachments(ship)
    if (!ids || (!ids.length && ship.lockedEquip === 1))
      return t(
        'RV couldn’t check the equipment slots on {ship}. Check the ship’s equipment before continuing.',
        { ship: clean(instanceLabel(state, 'ships', id)) || t('a selected ship') }
      )
    if (ids.length)
      linked.push(
        (clean(instanceLabel(state, 'ships', id)) || t('a selected ship')) +
          (ship.lv > 0 ? ' Lv. ' + ship.lv : '')
      )
  }
  const who = linked.join(', ') || t('the selected ships')
  return t('Check the equipment on {ships}. RV couldn’t verify the inventory or lock status.', {
    ships: who,
  })
}
// Each group of owned IDs describes one definite loss fact. Prefer the
// level-specific copy facts when they cover a whole form. Otherwise keep
// the total for that form and the individual markers on the selection rows.
// Never merge by name or quantity, or remove uncertainty or minimum details.
function overlappingLosses(list, state) {
  const groups = (rule, key = 'shipLossIds') => {
    const n = list.find((x) => x.ruleId === rule && x.status === 'KNOWN_RISK')
    return Array.isArray(n?.[key]) && n[key].length === n.severe?.length ? n[key] : null
  }
  const forms = groups('SHIP02'),
    copies = groups('SHIP_COPY')
  const skip = { SHIP02: new Set(), SHIP_COPY: new Set(), GEAR_COPY: new Set(), stars: new Map() }
  // A definite type loss already includes the marked instances. Preserve
  // improvement levels on that one line, even for a partial overlap.
  const types = groups('EQ02', 'gearLossIds'),
    gear = groups('GEAR_COPY', 'gearLossIds')
  if (types && gear) {
    const marked = new Map(gear.map(([id], i) => [id, i]))
    const stock = new Map((state?.assets?.gear ?? []).map((row) => [row.id, row]))
    types.forEach((ids, i) => {
      if (!ids.some((id) => marked.has(id))) return
      const levels = new Map()
      for (const id of ids) {
        if (marked.has(id)) skip.GEAR_COPY.add(marked.get(id))
        const value = stock.get(id)?.stars
        const level = Number.isInteger(value) ? '★' + value : t('Unknown improvement level')
        levels.set(level, (levels.get(level) ?? 0) + 1)
      }
      skip.stars.set(
        i,
        [...levels]
          .map(([level, count]) =>
            count > 1 && levels.size > 1 ? t('{count} at {level}', { count, level }) : level
          )
          .join(' / ')
      )
    })
  }
  if (!forms || !copies) return skip
  const individual = new Set(copies.flat()),
    covered = new Set()
  forms.forEach((ids, i) => {
    if (ids.every((id) => individual.has(id))) skip.SHIP02.add(i)
    else for (const id of ids) covered.add(id)
  })
  copies.forEach(([id], i) => {
    if (covered.has(id)) skip.SHIP_COPY.add(i)
  })
  return skip
}
function messages(assessment, a, state) {
  const out = [],
    add = (s) => {
      if (typeof s === 'string' && s && !out.includes(s)) out.push(s)
    }
  const list = notices(assessment),
    skip = overlappingLosses(list, state)
  const nested = [I.MOD_ACTION, I.SHIP_ACTION].includes(a.action)
  let gearUncertain = false,
    countUncertain = false
  function equipmentAlert(count = false) {
    if (a.action === I.IMP_ACTION)
      return t('This improvement may use equipment marked to keep. Check the target and materials.')
    if (!nested)
      return count
        ? t('RV can’t tell how many items will remain. Check the equipment you selected.')
        : t(uncertainMaterials)
    gearUncertain = true
    if (count) countUncertain = true
    return null
  }
  const hasItem = list.some((n) => ['ITEM_USE', 'ITEM_RIBBON'].includes(n.ruleId))
  if (a.action === I.ITEM_ACTION && [98, 99].includes(a.itemId) && hasItem) {
    const definite = list.some(
      (n) => ['ITEM_USE', 'ITEM_RIBBON'].includes(n.ruleId) && n.status === 'KNOWN_RISK'
    )
    add(
      t(
        definite
          ? 'Continuing will consume {item}. You can’t undo this.'
          : 'Once used, {item} can’t be recovered.',
        { item: itemName(a.itemId) }
      )
    )
    const secretary = currentSecretary(state)
    if (secretary) {
      add(
        t('Current secretary ship · {ship} Lv. {level}', {
          ship: secretary.name,
          level: secretary.level,
        })
      )
      add(t('Use this item on this ship?'))
    } else add(t('Use this item on your current secretary ship?'))
    if (
      !definite ||
      list.some(
        (n) => ['ITEM_USE', 'ITEM_RIBBON'].includes(n.ruleId) && strings(n.uncertain).length
      )
    )
      add(t('RV couldn’t confirm the effect or recipient.'))
  }
  for (const n of list) {
    if (n.issues?.length) {
      n.issues.forEach((x) => add(readinessMessage(x, state)))
      continue
    }
    const id = n.ruleId,
      risk = n.status === 'KNOWN_RISK',
      s = strip(n.summary),
      severe = strings(n.severe),
      unknown = strings(n.uncertain),
      facts = severe.length ? severe : [s]
    if (a.action === I.GEAR_ACTION && !risk && !state?.assets?.gear) {
      add(
        list.some((r) => r.ruleId === 'EQ01' || r.ruleId === 'EQ06')
          ? t(
              'The remaining count is uncertain. Check whether this will scrap equipment marked to keep.'
            )
          : t('RV can’t tell whether equipment marked to keep will also be scrapped.')
      )
      continue
    }
    if (['ITEM_USE', 'ITEM_RIBBON'].includes(id) && [98, 99].includes(a.itemId)) continue
    if (id === 'SORTIE_SUPPLIES') {
      for (const row of n.severe) {
        const name = clean(instanceLabel(state, 'ships', row.id)) || t('Ship')
        add(
          t('Fleet {fleet}, slot {slot} · {ship} — {supplies}', {
            fleet: row.deck,
            slot: row.slot,
            ship: name,
            supplies: row.shortages.map(L.supplies).join(', '),
          })
        )
      }
      if (!risk || unknown.length) add(t('RV couldn’t check supplies for all departing ships.'))
      continue
    }
    if (id === 'SORT01' && state?.participation) {
      for (const row of n.severe) {
        const name = clean(instanceLabel(state, 'ships', row.id))
        add(
          t('Fleet {fleet}, slot {slot} — {ship} · HP {hp}/{max}', {
            fleet: row.deckId,
            slot: row.slot,
            ship: name || t('Ship'),
            hp: row.hp,
            max: row.max,
          })
        )
      }
      const combinedStart =
        a.action === I.START &&
        a.deckId === 1 &&
        [1, 2, 3].includes(state.flag) &&
        state.participation.qualified === true
      const flagship = (row) =>
        combinedStart && (row.deckId === 1 || row.deckId === 2) && row.slot === 1
      if (n.severe.some(flagship))
        add(
          t(
            'Heavy damage (大破). A combined fleet can’t sortie if either flagship has moderate or heavy damage.'
          )
        )
      const others = n.severe.filter((row) => !flagship(row))
      if (others.length) {
        if (!state.participation.qualified)
          add(t('Heavy damage (大破). Check the ships listed before continuing.'))
        else
          add(
            t(
              others.length === 1
                ? 'Heavy damage (大破). If you continue, the damaged ship may sink.'
                : 'Heavy damage (大破). If you continue, the damaged ships may sink.'
            )
          )
      }
      if (!risk) {
        const reason = state.participation.reason
        if (reason === 'ESCORT_SELECTED_ALONE')
          add(t('Fleet 2 is the escort fleet. Check which fleet you selected.'))
        else if (reason === 'EVENT_MAP_UNCONFIRMED' || reason === 'MAP_FORMATION_CONFLICT')
          add(
            t(
              'RV couldn’t confirm the fleet setup for this map. Check your fleets before continuing.'
            )
          )
        else
          add(
            t(
              'Some ship conditions or fleet assignments are unknown. Check your fleets before continuing.'
            )
          )
      }
      continue
    }
    if (id === 'SORT01') {
      const found = s.match(
        /(?:^heavily damaged |Selected deck contains heavily damaged )(.+?)(?:; also |\. Proceed|\. Confirm|\.$|$)/i
      )
      if (found)
        add(
          t('Heavy damage (大破) — {ships}. The damaged ship may sink if you continue.', {
            ships: clean(found[1]),
          })
        )
      else if (risk)
        add(t('A ship in the fleet is heavily damaged (大破) and may sink if you continue.'))
      if (!risk || unknown.length || s.includes('; also '))
        add(t('Some ships’ conditions are unknown. Check your fleet before continuing.'))
      continue
    }
    if (id === 'EXPED01') {
      add(
        risk && n.supplyRows?.length
          ? t('The fleet needs fuel or ammunition. If you send it now, the expedition will fail.')
          : t('Check Fleet {fleet}. RV couldn’t verify every ship’s fuel and ammunition.', {
              fleet: a.deckId,
            })
      )
      continue
    }
    if (id === 'SHIP_COPY' || id === 'GEAR_COPY' || id === 'SHIP02' || id === 'EQ02') {
      const ship = id.startsWith('SHIP'),
        generic = ship ? t('This ship') : t('This equipment')
      if (id === 'EQ02' && Array.isArray(n.possibleCosts) && n.possibleCosts.length) {
        for (const cost of n.possibleCosts) {
          const name = clean(cost.name) || cost.name || generic
          add(
            t('{name} ×{count} — Marked to keep. Continuing may consume this equipment.', {
              name,
              count: cost.quantity,
            })
          )
        }
        if (unknown.length) add(equipmentAlert())
        continue
      }
      // Distinct owned IDs may have the same player-visible name and level.
      // Count matching copy losses within this rule before deduplicating prose.
      const counts = new Map()
      if (risk)
        facts.forEach((fact, i) => {
          if (skip[id]?.has(i)) return
          counts.set(fact, {
            count: (counts.get(fact)?.count ?? 0) + 1,
            stars: id === 'EQ02' && skip.stars.get(i),
          })
        })
      for (const [f, { count, stars }] of counts) {
        const m = f.match(
          /^(.+?)\s+(?:selected individual copy would be removed|selected acquisition protection x\d+|protected x\d+)/i
        )
        const name = ((m && clean(m[1])) || generic) + (stars ? ' ' + stars : '')
        const quantity =
          id === 'SHIP_COPY' || id === 'GEAR_COPY'
            ? count
            : Number(f.match(/(?:selected acquisition protection x|protected x)(\d+)/i)?.[1] ?? 1)
        if (quantity > 1)
          add(
            quantity === 2
              ? t('{name} ×2 — You’ll lose both copies marked to keep.', { name })
              : t('{name} ×{count} — You’ll lose all these copies marked to keep.', {
                  name,
                  count: quantity,
                })
          )
        else add(t('You’ll lose {name}, which you marked to keep.', { name }))
      }
      if (!risk || unknown.length) {
        const arr = unknown.length ? unknown : [s]
        for (const f of arr) {
          const m = f.match(
            /^(.+?)\s+(?:selected individual copy may |protected x\d+; possible|possible protected target transition)/i
          )
          if (m && clean(m[1]))
            add(t('You may lose {name}, which you marked to keep.', { name: clean(m[1]) }))
          else
            add(
              ship
                ? t('You may lose a ship marked to keep. Check the ships you selected.')
                : id === 'GEAR_COPY' || a.action !== I.GEAR_ACTION
                ? equipmentAlert()
                : t(
                    'RV couldn’t verify the keep setting or whether the equipment can be scrapped. Check your selection.'
                  )
            )
        }
      }
      continue
    }
    if (id === 'SHIP07') {
      const foreign = s.includes('foreign coastal defense'),
        domestic = s
          .replace(/foreign coastal defense \(utility unqualified\)/g, '')
          .includes('coastal defense')
      let matched = false
      if (/\bMaruyu\b/i.test(s)) {
        add(t('Maruyu can raise Luck. Check before continuing.'))
        matched = true
      }
      if (domestic) {
        add(t('Coastal defense ships may raise HP, Luck or ASW. Check before continuing.'))
        matched = true
      }
      if (foreign) {
        add(
          t(
            'The modernization bonus for this foreign coastal defense ship is unknown. Check before continuing.'
          )
        )
        matched = true
      }
      if (s.includes('documented conditional HP material opportunity')) {
        const identified = []
        if (s.includes('\u795e\u5a01')) identified.push('\u795e\u5a01')
        if (s.includes('\u745e\u7a42')) identified.push('\u745e\u7a42')
        add(
          t('{ships} may raise HP for eligible ships. Check before continuing.', {
            ships: identified.join(' / ') || '神威 / 瑞穂',
          })
        )
        matched = true
      }
      if (!matched || !risk)
        add(
          t('RV couldn’t confirm whether the materials or recipient qualify. Check your selection.')
        )
      continue
    }
    if (id === 'ITEM_GOAL' && a.itemId === 68) {
      const floor = s.match(/quest reserve\s+(\d+)/i)
      add(
        (risk
          ? t('You’ll have fewer saury left than you set aside for quests.')
          : t('RV can’t tell how many saury will remain. Check your quest reserve.')) +
          (floor ? ' ' + t('Quest reserve · {count}', { count: floor[1] }) : '')
      )

      continue
    }
    if (id === 'ITEM_USE' || id === 'ITEM_RIBBON') {
      add(
        risk
          ? t('This will consume an item you chose to keep. Check before continuing.')
          : t('The selected item may be consumed. Check before continuing.')
      )
      continue
    }
    if (['SHIP01', 'SHIP01_EXACT', 'SHIP05', 'EQ01', 'EQ06'].includes(id)) {
      const arr = [...severe.map((f) => [f, true]), ...unknown.map((f) => [f, false])]
      if (!arr.length) arr.push([s, risk])
      for (const [f, known] of arr) {
        const m = f.match(/^(.+?) total (\d+) -> (\d+(?:\.\.\d+)?) \(floor (\d+)\)/),
          last = f.match(/^(.+?) total (\d+) -> 0; last mapped family copy/)
        if (m) {
          const name = clean(m[1]) || t('Selected stock')
          add(
            t(
              known && a.action !== I.QUEST_ACTION
                ? '{name} · {before} → {after}. You’ll fall below the minimum of {min}.'
                : '{name} · {before} → {after}. You may fall below the minimum of {min}.',
              { name, before: m[2], after: m[3].replace('..', '–'), min: m[4] }
            )
          )
        } else if (last)
          add(
            t('{name} — Continuing will remove the last known copy across all forms.', {
              name: clean(last[1].replace(/ family$/, '')) || t('This ship and its remodels'),
            })
          )
        else if (known) add(t('You’ll have fewer left than the minimum you set.'))
        else
          add(
            id === 'EQ01' || id === 'EQ06'
              ? equipmentAlert(true)
              : t('RV can’t tell how many ships will remain. Check the ships you selected.')
          )
      }
      continue
    }
    if (id === 'EQ04' && a.action === I.IMP_ACTION && s.includes('Improved conversion target')) {
      add(t('This conversion may replace equipment improved to ★6 or higher.'))
      continue
    }
    if (id === 'SHIP03' || id === 'EQ04') {
      const match =
        id === 'SHIP03'
          ? s.match(/Selected ship investment at\/above Lv\d+:\s*(.+?)(?:;|\. Potential|$)/)
          : s.match(
              /(?:Selected improved equipment:|improved attached equipment )\s*(.+?)(?:;| at risk|\. Investment|$)/i
            )
      if (risk) {
        const warning =
            id === 'SHIP03'
              ? t('You’ll lose a ship at or above the level you set.')
              : t('You’ll lose improved equipment.'),
          details = match && clean(match[1])
        add(details ? t('{warning} · {details}', { warning, details }) : warning)
      }
      if (
        !risk ||
        unknown.length ||
        s.includes('eligibility unresolved') ||
        s.includes('assignment conflicts')
      )
        add(
          id === 'EQ04'
            ? a.action === I.GEAR_ACTION
              ? t(
                  'RV couldn’t verify the improvement level, lock status or ship assignment. Check the equipment.'
                )
              : equipmentAlert()
            : t(
                'RV couldn’t verify some ships’ levels or whether they can be dismantled. Check your selection.'
              )
        )
      continue
    }
    if (id === 'SHIP_REMODEL_OPPORTUNITY') {
      for (const f of facts) {
        const m = f.match(
          /^(.+?) documented remodel carriers (\d+) -> (\d+) \(selected floor (\d+)\)/
        )
        if (m) {
          const name = clean(m[1]) || t('Equipment from remodeling'),
            count = m[3],
            min = m[4]
          add(
            t(
              risk
                ? count === '1'
                  ? '{name} — You’ll have {count} eligible ship left, below your minimum of {min}.'
                  : '{name} — You’ll have {count} eligible ships left, below your minimum of {min}.'
                : count === '1'
                ? '{name} — You may have only {count} eligible ship left. Your minimum is {min}.'
                : '{name} — You may have only {count} eligible ships left. Your minimum is {min}.',
              { name, count, min }
            )
          )
        } else add(t('RV can’t tell how many eligible ships will remain. Check your selection.'))
      }
      if (unknown.length && risk) add(t('Some remodel paths are uncertain.'))
      continue
    }
    if (id === 'SHIP08') {
      if (a.action === I.MOD_ACTION && !state?.assets?.port?.some((s) => s.id === a.targetId))
        add(t('RV couldn’t identify the ship being modernized.'))
      equipmentAlert()
      continue
    }
    add(
      risk
        ? t('You may lose a ship or item marked to keep. Check your selection.')
        : t('The outcome is uncertain. Check your selection before continuing.')
    )
  }
  if (gearUncertain)
    add(
      equipmentConcern(a, state) +
        (countUncertain ? ' ' + t('The remaining equipment count is uncertain.') : '')
    )
  if (!out.length) add(t('The outcome is uncertain. Check your selection before continuing.'))
  return out
}
function presentation(assessment, a, state, policy) {
  try {
    // Only a validated selector descriptor enters the renderer.
    if (!a.valid || assessment.kind !== 'confirm') return null
    if (a.action === I.ADVANCE) {
      const messages = assessment.severe.map((row) => {
        const name = clean(instanceLabel(state, 'ships', row.id)) || t('Ship')
        const dc = assessment.protection?.get(row.id)
        const detail =
          dc === 'none'
            ? t('No damage control equipped')
            : dc === 'equipped'
            ? t('Damage control equipped')
            : t('Damage control status unknown')
        return t(
          assessment.uncertain.length
            ? 'Fleet {fleet}, slot {slot} — {ship} · Estimated HP {hp}/{max} · {status}'
            : 'Fleet {fleet}, slot {slot} — {ship} · HP {hp}/{max} · {status}',
          {
            fleet: row.deckId,
            slot: row.slot,
            ship: name,
            hp: row.hp,
            max: row.max,
            status: detail,
          }
        )
      })
      if (assessment.issues?.length)
        messages.push(...new Set(assessment.issues.map((x) => readinessMessage(x, state))))
      if (assessment.terminal)
        messages.push(
          t('{route} The noncombat exception is off.', { route: L.route(assessment.terminal) })
        )
      else if (assessment.severe.length) {
        const unverified = assessment.severe.some(
          (r) => !['none', 'equipped'].includes(assessment.protection?.get(r.id))
        )
        messages.push(
          t('A heavily damaged ship could sink in the next battle. Retreat is recommended.') +
            (unverified ? ' ' + t('Don’t assume damage control is available.') : '')
        )
      }
      if (assessment.uncertain.length)
        messages.push(
          t(
            'RV couldn’t confirm your fleet or the ships’ HP after battle. Check for heavy damage (大破) before advancing.'
          )
        )
      return {
        title:
          assessment.severe.length && !assessment.uncertain.length
            ? t('Heavy damage (大破). Advance anyway?')
            : t('Check your fleet before advancing'),
        messages,
      }
    }
    const result = {
      title: t(titles[a.action] ?? 'Check your selection'),
      messages: messages(assessment, a, state),
    }
    const selection = selectedShips(a, state, policy)
    if (selection) result.selection = selection
    if (a.action === I.EXP_ACTION) {
      const supply = notices(assessment).find(
        (n) => n.ruleId === 'EXPED01' && n.status === 'KNOWN_RISK'
      )
      if (supply?.supplyRows?.length) {
        result.title = t('Fleet needs resupply')
        result.fleet = a.deckId
        result.rows = supply.supplyRows
        result.uncertainty = !!supply.uncertain?.length
      }
    }
    const concerns = notices(assessment).filter(
      (n) => n.status === 'KNOWN_RISK' || n.status === 'UNKNOWN'
    )
    if (concerns.length === 1 && concerns[0].ruleId === 'SHIP_REMODEL_OPPORTUNITY')
      result.title = t('Equipment farming warning')
    if (
      a.action === I.START &&
      assessment.status === 'KNOWN_RISK' &&
      assessment.summary.startsWith('SORT01: heavily damaged')
    )
      result.title = t('Heavily damaged ship')
    if (concerns.length === 1 && concerns[0].ruleId === 'SORTIE_SUPPLIES')
      result.title =
        concerns[0].status === 'KNOWN_RISK'
          ? t('Sortie fleet needs resupply')
          : t('Check supplies before departure')
    if (a.action === I.ITEM_ACTION && assessment.summary.includes('REMINDER - '))
      result.title = t('Saury quest reserve')
    if (a.action === I.ITEM_ACTION && [98, 99].includes(a.itemId))
      result.title = t('This item can’t be recovered after use')
    return result
  } catch {
    return null
  }
}
module.exports = Object.freeze({ presentation })
