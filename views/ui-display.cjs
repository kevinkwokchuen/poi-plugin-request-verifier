'use strict'
// Display hints only. This module never feeds criteria, validation, inventory or request handling.
const baseline = require('../data/ui-display-data.json'),
  refresh = require('../data/ui-display-data-refresh.json'),
  families = require('../engine/ship-acquisition.cjs')
// Only typed acquisition fields reach a card. Never append maintenance prose.
const shipsByForm = new Map(
  baseline.ships.flatMap((s) => s.forms.map((f) => [f.id, f.displayName]))
)
const equipmentNames = new Map(baseline.gear.map((g) => [g.id, g.name]))
function mergeRoute(details, label, text) {
  const row = details.find((d) => d.label === label)
  if (row) row.text = [row.text, text].filter(Boolean).join(', ')
  else details.push({ label, text })
}
function equipmentRoutes(details, u) {
  if (u.secretaries) {
    const dev = details.find((d) => d.label === 'Development')
    if (dev) {
      const groups = u.secretaries.map((name) => ({
        name,
        members: refresh.secretaries[name]?.map((id) => shipsByForm.get(id)),
      }))
      if (groups.every((g) => g.members?.every(Boolean))) {
        dev.text = dev.text.split(' · ')[0] + ' · '
        dev.groups = groups
      }
    }
  }
  // Match by both equipment identities. A starting item can have several
  // outcomes, each with different second ships. Never use preparation helpers.
  if (u.arsenal) {
    const at = details.findIndex((d) => d.label === 'Akashi improvement')
    if (at >= 0) {
      const routes = details[at].text.split(' / ').flatMap((name) => {
        const route = u.arsenal.find((r) => equipmentNames.get(r.from) === name)
        if (!route) return [{ label: 'Akashi improvement', text: name }]
        const helpers = route.second.map((id) => shipsByForm.get(id))
        if (!helpers.every(Boolean)) throw Error('Invalid conversion helper identity')
        const second = helpers.length ? helpers.join(' / ') : 'No second ship required'
        return [{ label: 'Akashi improvement', text: name + '★Max (' + second + ')' }]
      })
      details.splice(at, 1, ...routes)
    }
  }
  if (u.quest) mergeRoute(details, 'Quest reward', u.quest)
  if (u.seasonalQuest) mergeRoute(details, 'Seasonal quest reward', u.seasonalQuest)
  if (u.recipe && shipsByForm.has(u.exampleShip))
    mergeRoute(details, 'Development example', u.recipe + ' · ' + shipsByForm.get(u.exampleShip))
}
function overlay(rows, updates) {
  const known = new Set(rows.map((r) => r.id)),
    by = new Map()
  for (const u of updates) {
    if (!known.has(u.id) || by.has(u.id)) throw Error('Invalid display refresh identity')
    by.set(u.id, u)
  }
  return rows.map((r) => {
    const u = by.get(r.id)
    if (!u) return r
    const details = r.details.map((d) => ({ ...d }))
    if (r.forms) {
      if (u.mapDrop) mergeRoute(details, 'Map drop', u.mapDrop)
      if (u.limitedDrop) mergeRoute(details, 'Limited drop', u.limitedDrop)
    } else equipmentRoutes(details, u)
    const added = u.formsAdd
    if (added !== undefined) {
      const ids = new Set(r.forms?.map((f) => f.id) ?? []),
        family = families.family(r.id)
      if (!Array.isArray(r.forms) || !Array.isArray(added) || !family || family.root !== r.id)
        throw Error('Invalid display refresh form identity')
      for (const f of added) {
        if (
          !Number.isSafeInteger(f?.id) ||
          !family.members.includes(f.id) ||
          ids.has(f.id) ||
          !f.name ||
          !f.displayName ||
          !f.type
        )
          throw Error('Invalid display refresh form identity')
        ids.add(f.id)
      }
    }
    return {
      ...r,
      guide: u.guide ?? r.guide,
      details,
      ...(added === undefined ? {} : { forms: [...r.forms, ...added] }),
    }
  })
}
const keepReward = (label) => label !== 'Past event reward' && label !== 'Past quest reward'
function withoutPastRewards(guide) {
  return guide
    .split('; ')
    .map((part) =>
      part
        .split(' / ')
        .filter((item) => keepReward(item.split(':')[0]))
        .join(' / ')
    )
    .filter(Boolean)
    .join('; ')
}
// Limited and ranking rewards alone do not establish a current acquisition route.
const regularRoutes = new Set([
  'Initial equipment',
  'Ship equipment',
  'Equipment listed on remodel',
  'Equipment from remodelling',
  'Development',
  'Akashi improvement',
  'Quest reward',
  'One-time quest reward',
  'Quest conversion',
  'Shop purchase',
])
// Reward codes by equipment master ID, matched to the existing recurrence
// hints using the Japanese quest reward table. Never used for quest checks.
const recurringCodes = {
  3: 'Fq6',
  20: 'Cq1, Fq9',
  21: 'Cq1',
  23: 'Cq1',
  24: 'Cq1',
  25: 'Cq4',
  27: 'Bq6',
  28: 'Bq6, Gy4',
  44: 'Bq11, Fq9',
  45: 'Cq3',
  49: 'Bm8, Cq4, Gy2, Gy3',
  51: 'Cq2, Fq6, Fq9',
  54: 'Bq9',
  63: 'Cq3',
  65: 'Cy3, Gy4',
  66: 'Fq6',
  68: 'Bq12, By7, Cq2, Dy2, Dy3, Fq9',
  72: 'By4',
  75: 'Bq11, Dy2',
  80: 'By5',
  90: 'By4',
  96: 'Fm1',
  106: 'By9',
  119: 'Cy3',
  129: 'Bq8, By12, Cy10, Cy16, Cy5, Cy7, Cy8',
  145: 'Bq5, By7, Cm1, Cy12, Dq1, Gy1',
  146: 'Bq10, Bq3, Bq8, By3, Cq1, Dy1, Dy2, Dy4, Dy7, Fm3',
  171: 'By11',
  200: 'By10',
  210: 'Fy6',
  213: 'Fy5',
  226: 'Bm8, Cq4, Dq2',
  227: 'By2, By6',
  238: 'Fy10',
  242: 'Cy1',
  249: 'Cy1',
  256: 'Cy6',
  266: 'Bq5',
  277: 'Cy6',
  285: 'By12',
  346: 'Fq9',
  348: 'By7',
  379: 'By16',
  534: 'Cy14',
  573: 'By16',
}
const questLabel = (s) =>
  s
    .replaceAll('One-time quest reward', 'Quest reward')
    .replaceAll('Quest conversion', 'Quest reward')
function questCodes(id, text) {
  const parts = text.split(', ').flatMap((value) => {
    const period = { Monthly: 'm', Quarterly: 'q', Annual: 'y' }[value]
    return period
      ? (recurringCodes[id] ?? '').split(', ').filter((code) => code[1] === period)
      : [value]
  })
  return [...new Set(parts)].join(', ')
}
function singleSource(groups) {
  if (groups.length !== 1) return
  const [{ name, members }] = groups
  return !members.length ? name : members.length === 1 ? members[0] : undefined
}
function gearRoutes(row) {
  const current = row.details.some((d) => regularRoutes.has(d.label))
  const initial = row.details.find((d) => d.label === 'Initial equipment')
  const remodel = row.details.filter(
    (d) => d.label === 'Equipment listed on remodel' || d.label === 'Equipment from remodelling'
  )
  const groups = remodel.flatMap((d) => d.groups ?? [])
  const initialName = singleSource(initial?.groups ?? [])
  const remodelName = !initial && singleSource(groups)
  const details = []
  for (const d of row.details) {
    if (d.label === 'Limited exchange' || (current && !keepReward(d.label))) continue
    if (d.label === 'Ship equipment' && !d.text && groups.length) continue
    if (remodel.includes(d)) {
      if (d === remodel[0] && groups.length)
        details.push({ label: 'Equipment listed on remodel', groups })
      continue
    }
    const label = questLabel(d.label)
    details.push({
      ...d,
      label,
      ...(label === 'Quest reward' && d.text ? { text: questCodes(row.id, d.text) } : {}),
    })
  }
  const guide = (current ? withoutPastRewards(row.guide) : row.guide)
    .split(' / ')
    .map((part) => {
      if (part === 'Limited exchange') return ''
      if (part.startsWith('Initial equipment for '))
        return (
          'Initial equipment from ' +
          (initialName ?? part.slice('Initial equipment for '.length).split('/').join(' / '))
        )
      if (part === 'Ship equipment' && initial) return ''
      if (part === 'Equipment from remodelling' || part === 'Ship equipment') {
        if (remodelName) return 'Initial equipment from ' + remodelName
        if (part === 'Equipment from remodelling')
          return remodel.some((d) => d.label === part && d.groups?.length) ? 'From remodeling' : ''
        if (groups.length && !details.some((d) => d.label === 'Ship equipment'))
          return 'From remodeling'
      }
      return questLabel(part)
    })
    .filter(Boolean)
    .join(' / ')
  return { ...row, guide, details }
}
function shipRoutes(row) {
  const guide = questLabel(withoutPastRewards(row.guide))
  const both = ['Construction', 'Large ship construction'].every((label) =>
    row.details.some((d) => d.label === label)
  )
  const details = row.details
    .filter((d) => keepReward(d.label) && !(both && d.label === 'Large ship construction'))
    .map((d) =>
      both && d.label === 'Construction'
        ? { ...d, label: 'Construction / Large ship construction' }
        : { ...d, label: questLabel(d.label) }
    )
  return { ...row, guide, details }
}
const source = {
  ...baseline,
  ships: overlay(baseline.ships, refresh.ship).map(shipRoutes),
  gear: overlay(baseline.gear, refresh.gear).map(gearRoutes),
}
const shipByRoot = new Map(source.ships.map((s) => [s.id, s])),
  formById = new Map(source.ships.flatMap((s) => s.forms.map((f) => [f.id, { ...f, root: s.id }]))),
  gearById = new Map(source.gear.map((g) => [g.id, g]))
const gearTypes = [
  ['Small guns', [1]],
  ['Medium guns', [2]],
  ['Large guns', [3, 38]],
  ['Torpedoes', [5, 22, 32]],
  ['Carrier fighters', [6]],
  ['Dive bombers', [7]],
  ['Torpedo bombers', [8, 58]],
  ['Carrier reconnaissance', [9, 94]],
  ['Jet-powered Fighters', [56]],
  ['Jet-powered Fighter-Bombers', [57]],
  ['Seaplane reconnaissance', [10, 85]],
  ['Seaplane bombers', [11]],
  ['Seaplane fighters', [45]],
  ['Large flying boats', [41]],
  ['Radar', [12, 13, 51, 93]],
  ['Anti-submarine', [14, 15, 40]],
  ['Secondary guns', [4, 81, 95]],
  ['Anti-aircraft guns', [21]],
  ['Landing craft', [24]],
  ['Amphibious Vehicles', [46]],
  ['Landing Forces', [52]],
  ['Transport Equipment', [30, 50]],
  ['Land-based attack aircraft', [47, 91]],
  ['Land-based Heavy Bombers', [53]],
  ['Land-based fighters', [48]],
  ['Land-based reconnaissance', [49]],
  ['Rotorcraft', [25]],
  ['Liaison Aircraft', [26]],
  ['Other', [16, 17, 18, 19, 23, 27, 28, 29, 31, 33, 34, 35, 36, 37, 39, 42, 43, 44, 54, 55]],
]
const formHint = (id) => formById.get(id)
// Separate player-facing text from source keys, numeric types and filter state.
const labels = new Map(
  Object.entries({
    'Small guns': 'Small Caliber Main Guns',
    'Medium guns': 'Medium Caliber Main Guns',
    'Large guns': 'Large Caliber Main Guns',
    Torpedoes: 'Torpedo Weapons',
    'Carrier fighters': 'Carrier-based Fighters',
    'Carrier reconnaissance': 'Carrier-based Reconnaissance Aircraft',
    'Seaplane reconnaissance': 'Reconnaissance Seaplanes',
    'Anti-submarine': 'Anti-Submarine Warfare',
    'Anti-aircraft guns': 'Anti-Aircraft Guns',
    Radar: 'Radars',
    'Land-based reconnaissance': 'Land-based Reconnaissance Aircraft',
    Other: 'Miscellaneous',
    'Amphibious assault ship': 'Amphibious Assault Ship (LHA)',
    'Armored carrier': 'Armored Aircraft Carrier (CVB)',
    'Aviation battleship': 'Aviation Battleship (BBV)',
    'Aviation cruiser': 'Aircraft Cruiser (CAV)',
    Battleship: 'Battleship (BB)',
    'Coastal defense ship': 'Coastal Defense Ship (DE)',
    Destroyer: 'Destroyer (DD)',
    'Fast battleship': 'Fast Battleship (FBB)',
    'Heavy cruiser': 'Heavy Cruiser (CA)',
    'Light carrier': 'Light Aircraft Carrier (CVL)',
    'Light cruiser': 'Light Cruiser (CL)',
    'Repair ship': 'Repair Ship (AR)',
    'Seaplane tender': 'Seaplane Carrier (AV)',
    'Standard carrier': 'Aircraft Carrier (CV)',
    Submarine: 'Submarine (SS)',
    'Submarine carrier': 'Submarine Aircraft Carrier (SSV)',
    'Submarine tender': 'Submarine Tender (AS)',
    'Supply ship': 'Supply Ships (AO)',
    'Torpedo cruiser': 'Torpedo Cruiser (CLT)',
    'Training cruiser': 'Training Cruiser (CT)',
    Carriers: 'Aircraft Carriers',
    'Coastal defense': 'Coastal Defense Ships',
    Submarines: 'Submarines & Tenders',
    Auxiliaries: 'Auxiliary Ships',
  })
)
function typeLabel(key) {
  return labels.get(key) ?? key.replace(/ [a-z]/g, (s) => s.toUpperCase())
}
function routeLabel(text) {
  return text
    .replaceAll('Equipment listed on remodel', 'From remodeling')
    .replaceAll('Akashi improvement', 'Akashi’s Arsenal')
    .replaceAll('Large ship construction', 'Large Ship Construction')
    .replaceAll('Historical temporary event item', 'Temporary event item')
    .replaceAll('Past acquisition', 'Previously obtainable')
}
const gearHint = (id) => gearById.get(id)
function rareReason(row) {
  const reason = questLabel(
    row.reason
      .split(' · ')
      .filter((item) => item !== 'Limited-time exchange')
      .join(' · ')
  )
  if (!reason.startsWith('One-time and annual quest rewards')) return reason
  const codes = gearHint(row.id)?.details.find((d) => d.label === 'Quest reward')?.text
  return codes ? 'Quest reward (' + codes + ')' : 'Quest reward'
}
const shipHint = (id) => shipByRoot.get(id)
// Render established acquisition facts in short player-facing language.
// A slash within a recipe, mount name or map node is not a ship separator.
const fullShipNames = new Map([
  ['翔鶴改二/改二甲 or 瑞鶴改二/改二甲', '翔鶴改二 / 翔鶴改二甲 / 瑞鶴改二 / 瑞鶴改二甲'],
  ['伊勢改/改二 or 日向改/改二', '伊勢改 / 伊勢改二 / 日向改 / 日向改二'],
  ['比叡改二/改二丙', '比叡改二 / 比叡改二丙'],
  ['Gambier Bay / 改 / Mk.II', 'Gambier Bay / Gambier Bay改 / Gambier Bay Mk.II'],
  ['Gotland / andra', 'Gotland / Gotland andra'],
  ['Jean Bart改 / Gloire改 / Algerie改', 'Jean Bart改 / Gloire改 / Algérie改'],
  ['Abruzzi改', 'L.d.S.D.d.Abruzzi改'],
  ['Coastal defense', 'DE'],
  ['Submarine or submarine tender', 'SS / AS'],
  ['Submarine or submarine tender · HQ Lv40+', 'SS / AS · HQ Lv40+'],
  ['Submarine tender (e.g. 大鯨)', 'AS (e.g. 大鯨)'],
  ['宗谷 (lighthouse or Antarctic form)', '宗谷(灯台補給船) / 宗谷(南極観測船)'],
])
function shipNames(text) {
  return (
    fullShipNames.get(text) ??
    text
      .replaceAll('宗谷 (special-service form)', '宗谷(特務艦)')
      .replaceAll(' or ', ' / ')
      .replace(/\s*\/\s*/g, ' / ')
  )
}
function detailView(details) {
  return (details ?? []).flatMap((d) => {
    if (d.label === 'Akashi improvement') return [{ ...d, text: 'From ' + d.text }]
    if (
      d.label === 'Ship equipment' &&
      d.text === '速吸 / 速吸改 / 日枝丸改; shop route also documented'
    )
      return [{ ...d, text: '速吸 / 速吸改 / 日枝丸改' }, { label: 'Shop purchase' }]
    if (d.label === 'Ship equipment' && d.text) return [{ ...d, text: shipNames(d.text) }]
    if (d.label === 'Development' && d.text) {
      const [recipe, ...ships] = d.text.split(' · ')
      const prefix = recipe.replaceAll('(Theoretical)', '(theoretical)')
      return [{ ...d, text: ships.length ? prefix + ' · ' + shipNames(ships.join(' · ')) : prefix }]
    }
    return [d]
  })
}
// Keep full type names in the filters. Group hovers only need the codes.
function developmentCode(member) {
  if (member === 'Special service ship') return 'ASU'
  if (member === 'Supply ship / Fleet oiler') return 'AO'
  return typeLabel(member).match(/\(([A-Z]+)\)$/)?.[1] ?? member
}
function groupView(g) {
  if (g.name === '陸軍特種船(R1)') return { ...g, name: '陸軍特種船' }
  if (g.name === '大和型') return { ...g, name: '大和級' }
  if (g.kind !== 'development') return g
  return { name: g.name.replace(/-group$/, ' group'), members: g.members.map(developmentCode) }
}
// Game master order is category first (api_type[2]), then api_sortno.
// Master ID alone interleaves categories; unknown metadata sorts last.
const positive = (n) => Number.isSafeInteger(n) && n > 0
const orderNumber = (n) => (positive(n) ? n : Number.MAX_SAFE_INTEGER)
function compareGear(a, b) {
  const ah = gearHint(a.id),
    bh = gearHint(b.id)
  return (
    orderNumber(ah?.type ?? a.gameType) - orderNumber(bh?.type ?? b.gameType) ||
    orderNumber(ah?.sort ?? a.gameSort) - orderNumber(bh?.sort ?? b.gameSort) ||
    orderNumber(a.id) - orderNumber(b.id) ||
    String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ja')
  )
}
// Inventory tabs are views of owned instances only. Preserve the source
// arrays for copy numbering, ownership totals and the player's minimums.
function displayGroups(owned, hideLocked) {
  const visible = (copy) => !hideLocked || copy.locked !== 1
  const ships = [],
    gear = []
  for (const g of owned.ships) {
    const forms = []
    for (const f of g.forms) {
      const copies = f.copies.filter(visible)
      if (copies.length)
        forms.push({ ...f, type: formHint(f.id)?.type ?? 'Other', allCopies: f.copies, copies })
    }
    if (!forms.length) continue
    const display = forms.find((f) => f.id === g.family) ?? forms[0]
    ships.push({ ...g, display, name: display.name, forms, missingForms: 0 })
  }
  for (const g of owned.gear) {
    const copies = g.copies.filter(visible)
    if (copies.length)
      gear.push({
        ...g,
        type: gearHint(g.id)?.type ?? g.gameType ?? null,
        allCopies: g.copies,
        copies,
      })
  }
  return { ships, gear }
}
function matching(rows, kind, { query = '', type = '' } = {}) {
  const q = query.trim().toLocaleLowerCase(),
    match = (s) => typeof s === 'string' && s.toLocaleLowerCase().includes(q)
  const out = rows.filter((g) => {
    const ship = kind === 'ships',
      forms = ship ? g.forms : [g]
    if (
      q &&
      !match(g.name) &&
      !forms.some((f) => match(f.name) || match(f.displayName)) &&
      !(ship && match(shipHint(g.family ?? g.display.id)?.reading))
    )
      return false
    if (type == null || type === '') return true
    const types = Array.isArray(type) ? type : [type]
    if (ship) return forms.some((f) => types.includes(f.type))
    return types.some((t) =>
      t === 'Other'
        ? gearTypes.find((x) => x[0] === t)[1].includes(g.type) ||
          !gearTypes.some((x) => x[1].includes(g.type))
        : Boolean(gearTypes.find((x) => x[0] === t)?.[1].includes(g.type))
    )
  })
  if (kind !== 'ships') return out.sort(compareGear)
  const hint = (g) => shipHint(g.family ?? g.display.id)
  return out.sort(
    (a, b) =>
      (hint(a)?.sort ?? Infinity) - (hint(b)?.sort ?? Infinity) ||
      a.name.localeCompare(b.name, 'ja')
  )
}
const shipTypes = [...new Set(source.ships.flatMap((s) => s.forms.map((f) => f.type)))].sort()
module.exports = Object.freeze({
  typeLabel,
  routeLabel,
  rareReason,
  detailView,
  groupView,
  displayGroups,
  matching,
  compareGear,
  shipHint,
  formHint,
  gearHint,
  shipTypes,
  gearTypes,
  protectedList: source.protectedList,
})
