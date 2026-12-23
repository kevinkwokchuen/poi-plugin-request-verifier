'use strict'
// Qualify the host interfaces used by this plugin, not a specific build.
// Never read or change the host archive, profile or transport.
const path = require('node:path')
const servers = require('../data/servers.json')
const homepage = 'https://play.games.dmm.com/game/kancolle'
const pluginName = 'poi-plugin-request-verifier'
const methods = (obj, names) => names.every((n) => typeof obj?.[n] === 'function')
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
function supportedPoi(value) {
  const m =
    typeof value === 'string' &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(value)
  if (!m) return false
  const [major, minor, patch] = m.slice(1, 4).map(Number)
  if (![major, minor, patch].every(Number.isSafeInteger)) return false
  return (
    major > 12 ||
    (major === 12 && (minor > 0 || (minor === 0 && (patch > 1 || (patch === 1 && !m[4])))))
  )
}
function contextOk(win, proc, dirname, store, config) {
  try {
    if (
      win.isMain !== true ||
      ![false, undefined].includes(win.isSafeMode) ||
      !supportedPoi(win.POI_VERSION) ||
      proc.type !== 'renderer' ||
      typeof proc.versions?.electron !== 'string' ||
      !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/.test(proc.versions.electron) ||
      typeof win.PLUGIN_PATH !== 'string' ||
      !path.isAbsolute(win.PLUGIN_PATH) ||
      !path.isAbsolute(dirname) ||
      path.resolve(dirname) !== path.resolve(win.PLUGIN_PATH, 'node_modules', pluginName)
    )
      return false
    if (
      !methods(store, ['getState', 'subscribe', 'dispatch']) ||
      !methods(config, ['get', 'set']) ||
      !methods(win, [
        'addEventListener',
        'removeEventListener',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
      ]) ||
      !methods(win.document, ['querySelectorAll', 'createElement']) ||
      !methods(win.document.body, ['append']) ||
      !methods(win.performance, ['now']) ||
      !Number.isFinite(win.performance.timeOrigin) ||
      !Number.isFinite(win.performance.now())
    )
      return false
    const state = store.getState()
    // Empty game data is legitimate before login; the reducer interfaces must exist.
    return (
      [
        state,
        state?.layout,
        state?.layout?.webview,
        state?.info,
        state?.const,
        state?.sortie,
      ].every(record) && Object.hasOwn(state.layout.webview, 'ref')
    )
  } catch {
    return false
  }
}
function uniqueView(win, store) {
  try {
    const v = store.getState()?.layout?.webview?.ref,
      rows = win.document.querySelectorAll('webview.kancolle-webview')
    return rows.length === 1 &&
      rows[0] === v &&
      v.isConnected === true &&
      methods(v, [
        'isReady',
        'getURL',
        'getWebContents',
        'addEventListener',
        'removeEventListener',
        'getBoundingClientRect',
        'getAttribute',
        'setAttribute',
        'hasAttribute',
        'removeAttribute',
      ]) &&
      methods(v.classList, ['add', 'remove'])
      ? v
      : null
  } catch {
    return null
  }
}
function viewState(win, store, expected) {
  const v = uniqueView(win, store)
  if (!v || v !== expected) return 'INVALID'
  try {
    const ready = v.isReady()
    if (typeof ready !== 'boolean') return 'INVALID'
    let url
    try {
      url = v.getURL()
    } catch {
      if (!ready) return 'WAITING'
      return 'INVALID'
    }
    if (url === homepage) return ready ? 'READY' : 'WAITING'
    return !ready && !url ? 'WAITING' : 'INVALID'
  } catch {
    return 'INVALID'
  }
}
function selectView(win, store) {
  const v = uniqueView(win, store)
  return v && viewState(win, store, v) === 'READY' ? v : null
}
function findFrame(view) {
  try {
    const contents = view.getWebContents()
    if (contents?.isDestroyed?.()) return null
    const frames = contents?.mainFrame?.framesInSubtree
    if (!Array.isArray(frames)) return null
    const matches = []
    for (const frame of frames) {
      if (typeof frame?.url !== 'string') return null
      let u
      try {
        u = new URL(frame.url)
      } catch {
        continue
      }
      if (
        ['http:', 'https:'].includes(u.protocol) &&
        !u.port &&
        servers.includes(u.hostname) &&
        u.pathname === '/kcs2/index.php'
      )
        matches.push({ frame, origin: u.origin })
    }
    if (matches.length !== 1) return null
    const found = matches[0],
      frame = found.frame
    return typeof frame.executeJavaScript === 'function' &&
      frame.detached !== true &&
      !frame.isDestroyed?.()
      ? found
      : null
  } catch {
    return null
  }
}
module.exports = Object.freeze({ contextOk, uniqueView, selectView, viewState, findFrame })
