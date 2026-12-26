'use strict'
// Only adapt display records returned by the selector. Leave the
// catalogue, matching, route eligibility, ordering and group codes intact.
const UI = require('./ui-display.cjs')
const { t } = require('../locale.cjs')
const aliases = new Map([
  ['Supply Ships (AO)', 'Supply Ship (AO)'],
  ['Liaison Aircraft', 'Anti-Submarine Patrol Aircraft'],
  ['Limited quest reward', 'Limited-time quest reward'],
  ['Cy6 (July annual, ★+5)', 'Cy6 (annual, July, ★+5)'],
  ['Special service ship', 'Special Service Ship (ASU)'],
  ['Landing Craft And Transport', 'Landing Craft and Transport'],
  ['Land-based Attack Aircraft And Heavy Bombers', 'Land-based Attack Aircraft and Heavy Bombers'],
])
const type = (key) => label(UI.typeLabel(key))
const assignment = (value) =>
  value === 'Ship name unavailable' || value === 'Assignment unclear' ? t(value) : value
const equipment = (value) => (value === 'Equipment name unavailable' ? t(value) : value)
const label = (value) => t(aliases.get(value) ?? value)
const season = (value) => t(value === 'Early spring' ? 'Early Spring' : value)
function event(text) {
  const m = /^(Early [Ss]pring|Spring|Early Summer|Summer|Fall) (\d{4}) (.+)$/.exec(text)
  if (!m) return text
  const [, when, year, nodes] = m
  return t('{season} {year} · {nodes}', { season: season(when), year, nodes })
}
function quest(text) {
  return text.replace(
    /Cy6 \(July annual, ★\+5\)|F73 \(one of two ships\)|Monthly|Quarterly|Annual/g,
    label
  )
}
function reward(part) {
  const codes = /^Quest reward \((.+)\)$/.exec(part)
  if (codes) return t('Quest reward ({codes})', { codes: quest(codes[1]) })
  const m = /^(\d{4}) (.+) event reward$/.exec(part)
  if (!m) return label(part)
  const [, year, when] = m
  return t('{year} {season} event reward', { year, season: season(when) })
}
const reason = (row) => UI.rareReason(row).split(' · ').map(reward).join(' · ')
function guide(raw) {
  const value = UI.routeLabel(raw)
  if (value === 'Construction / Large Ship Construction')
    return t('Construction / Large Ship Construction')
  // Split only at a recognized route boundary, never within a name or a node.
  return value
    .split(
      /( \/ |; )(?=(?:Starter ship|Construction|Large Ship Construction|Map drop|Past event drop|Initial equipment|Ship equipment|From remodeling|Akashi’s Arsenal|Shop purchase|Previously obtainable|Temporary event item|Quest reward|Limited quest reward|Seasonal quest reward|Past quest reward|Ranking reward|Event reward|Past event reward|Development)\b)/
    )
    .map((part) => {
      if (part.startsWith('Initial equipment from '))
        return t('Initial equipment from {ship}', { ship: part.slice(23) })
      const m = /^(Map drop|Past event drop): (.+)$/.exec(part)
      if (!m) return reward(part)
      const [, source, text] = m
      return t('{source} — {details}', { source: t(source), details: event(text) })
    })
    .join('')
}
function helper(value) {
  if (value === 'SS / AS · HQ Lv40+') return t('SS / AS · HQ Lv40+')
  return value
    .split(' / ')
    .map((part) => {
      let m = /^AS \(e\.g\. (.+)\)$/.exec(part)
      if (m) return t('AS (e.g. {ship})', { ship: m[1] })
      m = /^(.+) class(?: (?:excluding|except) (.+)| \((.+) example\))?$/.exec(part)
      if (!m) return part
      const [, name, except, example] = m
      return t(
        except
          ? '{class} class except {ship}'
          : example
          ? '{class} class (e.g. {ship})'
          : '{class} class',
        { class: name, ship: except || example }
      )
    })
    .join(' / ')
}
function detailText({ label: source, text }) {
  if (!text) return text
  if (text === 'Drop locations not ranked') return t(text)
  if (source === 'Past event drop') return event(text)
  if (source === 'Quest reward') return quest(text)
  if (source === 'Akashi improvement') {
    const original = text.replace(/^From /, '')
    const m = /^(.+)★Max \((.+)\)$/.exec(original)
    if (!m) return t('From {equipment}', { equipment: original })
    const [, equipment, second] = m
    const helpers = second === 'No second ship required' ? t('No second ship required') : second
    return t('From {equipment}', {
      equipment: t('{equipment} ★MAX ({helpers})', { equipment, helpers }),
    })
  }
  if (source === 'Development' || source === 'Development example') {
    const [raw, ...rest] = text.split(' · ')
    const recipe = raw.endsWith(' (theoretical)')
      ? t('{recipe} (theoretical)', { recipe: raw.slice(0, -14) })
      : raw
    if (!rest.length) return recipe
    return t('{recipe} · {ship}', { recipe, ship: helper(rest.join(' · ')) })
  }
  return text
}
function details(rows) {
  return UI.detailView(rows).map((row) => ({
    ...row,
    heading: guide(row.label),
    text: detailText(row),
  }))
}
function group(raw) {
  const view = UI.groupView(raw)
  return raw.kind === 'development' ? { ...view, name: label(view.name) } : view
}
module.exports = { type, guide, assignment, equipment, details, reason, group }
