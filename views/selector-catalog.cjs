'use strict'
// Presentation-only catalog. Never used to qualify a request or add protection automatically.
const ship = require('../engine/ship-acquisition.cjs'),
  remodel = require('../engine/remodel-opportunity.cjs')
const positive = (n) => Number.isSafeInteger(n) && n > 0
const safeName = (n) =>
  typeof n === 'string' &&
  n.length > 0 &&
  n.length <= 100 &&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(n)
function rows(raw, equipment = false) {
  const out = new Map(),
    duplicate = new Set()
  for (const x of Object.values(raw ?? {})) {
    if (!positive(x?.api_id) || !safeName(x.api_name)) continue
    if (out.has(x.api_id)) {
      duplicate.add(x.api_id)
      continue
    }
    const r = {
      id: x.api_id,
      name: x.api_name,
      icon: positive(x.api_type?.[3]) ? x.api_type[3] : null,
    }
    if (equipment && positive(x.api_type?.[2])) r.gameType = x.api_type[2]
    if (equipment && positive(x.api_sortno)) r.gameSort = x.api_sortno
    out.set(x.api_id, r)
  }
  for (const id of duplicate) out.delete(id)
  return out
}
function counts(owned) {
  if (!Array.isArray(owned)) return null
  const out = new Map()
  for (const r of owned) {
    if (!positive(r?.master)) continue
    out.set(r.master, (out.get(r.master) ?? 0) + 1)
  }
  return out
}
function carrierTotal(row, keys = row.sourceIds) {
  if (!row.formCounts) return null
  let sum = 0
  for (const id of remodel.eligibleForms(row.id, keys)) sum += row.formCounts.get(id) ?? 0
  return sum
}
function catalog(rawShips, rawGear, ownedShips, ownedGear, hints = {}) {
  const sm = rows(rawShips),
    em = rows(rawGear, true),
    sc = counts(ownedShips),
    ec = counts(ownedGear)
  const ships = [...sm.values()].map((r) => {
    const f = ship.family(r.id)
    return {
      ...r,
      owned: sc?.get(r.id) ?? (sc ? 0 : null),
      family: f?.root ?? null,
      familyName: f ? sm.get(f.root)?.name ?? null : null,
      forms: f ? f.members.flatMap((id) => (sm.has(id) ? [sm.get(id).name] : [])) : [],
    }
  })
  const gear = [...em.values()].map((r) => ({ ...r, owned: ec?.get(r.id) ?? (ec ? 0 : null) }))
  // The remodel graph determines reward coverage even when the loaded master list is incomplete.
  // Reference hints affect display only. Current master names take precedence.
  const shipName = (id) => {
    const current = sm.get(id),
      hint = hints.formHint?.(id)
    return current?.name ?? (hint?.id === id && safeName(hint.name) ? hint.name : null)
  }
  const rewards = remodel.equipmentTypes().map((id) => {
    const current = em.get(id),
      hint = hints.gearHint?.(id),
      sourceIds = remodel.carrierSources(id)
    const r = current ?? {
      id,
      name: hint?.id === id && safeName(hint.name) ? hint.name : 'Equipment name unavailable',
      icon: null,
      historical: true,
    }
    const carriers = sourceIds.flatMap((from) => {
      const targetId = remodel.opportunity(from, id).to,
        name = shipName(targetId)
      if (!name) return []
      const forms = [...remodel.eligibleForms(id, [from])].map((master) => ({
        id: master,
        name: shipName(master),
        owned: sc ? sc.get(master) ?? 0 : null,
      }))
      const owned = sc ? forms.reduce((n, f) => n + f.owned, 0) : null
      return [{ id: from, targetId, name, forms, owned, historical: !sm.has(targetId) }]
    })
    const row = {
      ...r,
      owned: ec?.get(id) ?? (ec ? 0 : null),
      carrierCount: sourceIds.length,
      sourceIds: [...sourceIds],
      formCounts: sc,
      carriers,
    }
    return { ...row, ownedCarriers: carrierTotal(row) }
  })
  return { ships, gear, rewards }
}
function filter(rows, query, ownedOnly) {
  const q = query.trim().toLocaleLowerCase()
  return rows
    .filter(
      (r) =>
        (!ownedOnly || r.owned > 0) &&
        (!q ||
          [
            r.name,
            r.familyName,
            ...(r.forms ?? []),
            ...(r.carriers ?? []).flatMap((x) => [x.name, ...x.forms.map((f) => f.name)]),
          ].some((n) => n?.toLocaleLowerCase().includes(q)))
    )
    .sort((a, b) => (b.owned ?? 0) - (a.owned ?? 0) || a.name.localeCompare(b.name, 'ja'))
}
function floor(map, id, value) {
  if (!positive(id) || !Number.isSafeInteger(value) || value < 0 || value > 4096) return map
  const next = { ...map }
  if (value) next[id] = value
  else delete next[id]
  return next
}
function toggle(list, id, enabled) {
  return enabled ? [...new Set([...list, id])] : list.filter((x) => x !== id)
}
// Keep obsolete source choices dormant on disk when unrelated settings change.
function activeFloor(list, id) {
  const saved = list.find((x) => x.equipment === id)
  if (!saved || !remodel.carrierSources(id).length) return undefined
  if (saved.sources === undefined) return saved
  return remodel.selection([saved])?.[0]
}
function carrierFloor(list, id, value) {
  if (
    !positive(id) ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 4096 ||
    !remodel.carrierSources(id).length
  )
    return list
  const old = activeFloor(list, id)
  return value
    ? [...list.filter((x) => x.equipment !== id), { ...old, equipment: id, minCarriers: value }]
    : list.filter((x) => x.equipment !== id)
}
const compareShipCopies = (a, b) => (b.lv ?? 0) - (a.lv ?? 0) || a.id - b.id
function groups(catalog, ownedShips, ownedGear) {
  const sm = new Map(catalog.ships.map((r) => [r.id, r])),
    em = new Map(catalog.gear.map((r) => [r.id, r])),
    g = new Map(),
    equipment = new Map(),
    assignments = new Map()
  let missingShips = 0,
    missingGear = 0
  for (const s of ownedShips ?? []) {
    if (!positive(s?.id) || !positive(s.master)) continue
    const r = sm.get(s.master)
    for (const id of [...(s.slots ?? []), s.ex])
      if (positive(id)) {
        const v = r?.name ?? 'Ship name unavailable'
        assignments.set(id, assignments.has(id) ? 'Assignment unclear' : v)
      }
    if (!r) {
      missingShips++
      continue
    }
    const key = r.family === null ? 'form:' + r.id : 'family:' + r.family
    if (!g.has(key))
      g.set(key, {
        key,
        name: r.familyName ?? r.name,
        display: r,
        family: r.family,
        forms: new Map(),
        count: 0,
      })
    const group = g.get(key)
    if (!group.forms.has(r.id)) group.forms.set(r.id, { ...r, copies: [] })
    group.forms.get(r.id).copies.push({ id: s.id, master: s.master, lv: s.lv, locked: s.locked })
    group.count++
  }
  for (const s of ownedGear ?? []) {
    if (!positive(s?.id) || !positive(s.master)) continue
    const r = em.get(s.master)
    if (!r) {
      missingGear++
      continue
    }
    if (!equipment.has(r.id)) equipment.set(r.id, { ...r, copies: [] })
    equipment.get(r.id).copies.push({
      id: s.id,
      master: s.master,
      stars: s.stars,
      locked: s.locked,
      assignment: assignments.get(s.id) ?? null,
    })
  }
  const sort = (a, b) => a.name.localeCompare(b.name, 'ja')
  const ships = [...g.values()]
    .map((x) => {
      // Begin with owned families; expand exact documented members, preferring current master names.
      const family = x.family === null ? null : ship.family(x.family),
        ids = family?.members ?? [...x.forms.keys()]
      const forms = []
      let missingForms = 0
      for (const id of ids) {
        const owned = x.forms.get(id),
          current = sm.get(id)
        if (owned) {
          forms.push({ ...owned, copies: owned.copies.sort(compareShipCopies) })
          continue
        }
        if (current) {
          forms.push({ ...current, copies: [] })
          continue
        }
        missingForms++
      }
      const root = forms.find((f) => f.id === x.family)
      return { ...x, name: root?.name ?? x.name, display: root ?? x.display, forms, missingForms }
    })
    .sort(sort)
  const gear = [...equipment.values()]
    .map((r) => ({
      ...r,
      copies: r.copies.sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || a.id - b.id),
    }))
    .sort(sort)
  return { ships, gear, missingShips, missingGear }
}
function copyToggle(list, row, enabled) {
  if (!positive(row?.id) || !positive(row.master)) return list
  return enabled
    ? [...list.filter((r) => r.id !== row.id), { id: row.id, master: row.master }]
    : list.filter((r) => r.id !== row.id)
}
module.exports = Object.freeze({
  catalog,
  filter,
  floor,
  toggle,
  activeFloor,
  carrierFloor,
  carrierTotal,
  groups,
  compareShipCopies,
  copyToggle,
})
