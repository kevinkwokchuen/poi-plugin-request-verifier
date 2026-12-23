'use strict'
// poi owns the language. Read the bundled, unnormalized English keys directly
// so punctuation, sparse defaults and braces in master names are unambiguous.
const dictionaries = {
  'en-US': require('./i18n/en-US.json'),
  'zh-CN': require('./i18n/zh-CN.json'),
  'zh-TW': require('./i18n/zh-TW.json'),
  'ja-JP': require('./i18n/ja-JP.json'),
  'ko-KR': require('./i18n/ko-KR.json'),
}
let host
try {
  host = require('views/env-parts/i18next').default
} catch {}
function language() {
  const code = host?.language ?? globalThis.window?.language
  return Object.hasOwn(dictionaries, code) ? code : 'en-US'
}
function listen(fn) {
  host?.on?.('languageChanged', fn)
  return () => host?.off?.('languageChanged', fn)
}
function t(key, values) {
  if (!Object.hasOwn(dictionaries['en-US'], key)) return key
  const text = dictionaries[language()][key] || dictionaries['en-US'][key]
  return values
    ? text.replace(/\{(\w+)\}/g, (token, name) =>
        Object.hasOwn(values, name) ? String(values[name]) : token
      )
    : text
}
function statusText(value, compact = false) {
  const text = typeof value === 'function' ? value() : t(value)
  const prefix = t('On') + ' · '
  return compact && text.startsWith(prefix) ? text.slice(prefix.length) : text
}
// Translate presentation text only. Keep the rule inputs unchanged.
function route(value) {
  const match = /^(\d+-\d+) ([A-Z]) leads directly to (harbour|resource node) ([A-Z])\.$/.exec(
    value
  )
  if (!match) return value
  const [, map, from, kind, to] = match
  return t(
    kind === 'harbour'
      ? '{map} {from} leads directly to harbor {to}.'
      : '{map} {from} leads directly to resource node {to}.',
    { map, from, to }
  )
}
function sortie(value) {
  if (value === 'Sortie in progress. HP unverified. Check before advancing.')
    return t('On · Sortie in progress. HP unknown. Check before advancing.')
  for (const [prefix, key] of [
    ['Sortie in progress. ', 'On · Sortie in progress. {route}'],
    ['Heavy damage (大破). ', 'On · Heavy damage (大破). {route}'],
  ]) {
    if (value.startsWith(prefix)) {
      const raw = value.slice(prefix.length),
        localized = route(raw)
      if (localized !== raw || raw.includes(' leads directly to '))
        return t(key, { route: localized })
    }
  }
  return t('On · ' + value)
}
function supplies(value) {
  const match = /^(Fuel|Ammunition) (\d+)\/(\d+)$/.exec(value)
  if (!match) return value
  const [, resource, current, max] = match
  return t('{resource} {current}/{max}', { resource: t(resource), current, max })
}
module.exports = { t, language, listen, statusText, route, sortie, supplies }
