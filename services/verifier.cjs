'use strict'
const L = require('../locale.cjs'),
  { t } = L
const { useSelector } = require('react-redux')
const { config } = require('views/env')
const policy = require('../settings/player-settings.cjs')
const { message, renderPanel } = require('../views/panel.cjs')
const { store } = require('views/create-store')
const { randomUUID } = require('node:crypto')
const { contextOk, uniqueView, selectView, findFrame } = require('./host-check.cjs')
const requestInterceptor = require('../bridge/request-interceptor.cjs')
const { createMasking } = require('./masking.cjs')
const maskingSettings = require('../settings/masking-settings.cjs')
const cancelMessage = 'Request canceled. The cat error screen is expected. Please reload the game.'
const initializationWarning =
  'Insufficient data to verify this action. Please return to port to restore protection.'
const protectionLost =
  'Request Verifier is on, but protection is unavailable. Game actions may go through without a warning.'
const { createFleet, targets, PORT, account } = require('./fleet.cjs')
const { createOverlay } = require('../views/warning-overlay.cjs')
const { presentation } = require('../views/warning-model.cjs')
const { decodeFields, ADVANCE } = require('../bridge/request-interpreter.cjs')
const { GEAR, readPaths, passiveAdvanceRead } = require('./runtime-state.cjs')
const { createWarningEvidenceTrace } = require('./warning-evidence-diagnostic.cjs')
const now = () => performance.timeOrigin + performance.now()
const { selectDisplay, publish } = require('../state/display.cjs')
// Local developer-console diagnostics: bounded codes only. Never print a
// request, URL, exception, player/account information or game response.
const diagnosticReasons = new Set([
  'CONTEXT_CHANGED',
  'CONTEXT_RESET',
  'REQUEST_CHANGED',
  'OTHER_REQUEST_STARTED',
  'GAME_EVENT_CHANGED',
  'STATE_CHANGED',
  'SETTINGS_CHANGED',
  'ACCOUNT_CHANGED',
  'INVENTORY_REFRESH_UNVERIFIED',
  'INVALID_WARNING_STATE',
  'WARNING_ASSESSED',
  'USER_CANCEL',
  'CONTEXT',
  'REFRESH',
  'IDENTITY',
  'INVALID',
  'PRESENTATION',
  'ASSESSMENT_ERROR',
  'INTERCEPTOR_UNAVAILABLE',
  'PREVIOUS_REQUEST_UNCONFIRMED',
  'REFRESH_PENDING',
  'EVENT_QUEUE_BUSY',
  'DUPLICATE_REQUEST',
  'INVALID_REQUEST',
  'ADVANCE_REFRESH_TIMEOUT',
  'ADVANCE_REFRESH_UNVERIFIED',
  'INITIALIZATION_DATA_UNAVAILABLE',
  'CONFIRMATION_TIMEOUT',
  'HANDOFF_TIMEOUT',
  'CHANGED',
  'CANCELLED',
  'OVERLAP',
  'STOPPED',
  'CONNECTION_FAULT',
  'PREVIOUS_RESULT_MISSING',
])
const diagnosticRefreshes = new Set([
  'BATTLE_RESULT',
  'BATTLE_RESULT_AND_SHIP_DECK',
  'SHIP_DECK',
  'EQUIPMENT_LIST',
  'REQUIRE_INFO',
  'SHIP_DETAILS',
  'PORT',
  'OTHER_REFRESH',
  'NAVIGATION_READ',
  'NONE',
])
const diagnosticRules = new Set(require('../engine/criteria.cjs').registry.map((rule) => rule.id))
const diagnosticAssessmentStatuses = new Set(['KNOWN_RISK', 'UNKNOWN'])
function diagnose(reason, action, refresh, assessment, evidenceContext) {
  try {
    const code = diagnosticReasons.has(reason) ? reason : 'ASSESSMENT_ERROR'
    const target = Object.values(targets).includes(action) ? action : 'UNKNOWN'
    const value = typeof refresh === 'function' ? refresh() : refresh
    const read = diagnosticRefreshes.has(value) ? value : 'NONE'
    const status = diagnosticAssessmentStatuses.has(assessment?.status)
      ? assessment.status
      : 'UNCLASSIFIED'
    const checks = Array.isArray(assessment?.presentationNotices)
      ? [
          ...new Set(
            assessment.presentationNotices
              .filter(
                (n) => diagnosticRules.has(n?.ruleId) && diagnosticAssessmentStatuses.has(n.status)
              )
              .map((n) => n.ruleId + ':' + n.status)
          ),
        ].slice(0, 24)
      : []
    const suffix =
      code === 'WARNING_ASSESSED'
        ? ' assessment=' + status + ' rules=' + (checks.join(',') || 'UNCLASSIFIED')
        : ''
    const context = typeof evidenceContext === 'function' ? ' ' + evidenceContext() : ''
    console.warn(
      `[Request Verifier] reason=${code} action=${target} refresh=${read}${suffix}${context}`
    )
  } catch {} // Diagnostics must never affect gameplay or protection.
}
let stopLanguage,
  publishing = false
const {
  enabledKey,
  hideLockedKey,
  previousEnabled,
  previousHideLocked,
  readPreference,
  migratePreference,
} = require('../settings/settings-keys.cjs')
let saveTimer = null,
  unsaved = null
let loaded = false,
  loadId = 0,
  current = null,
  blocked = false,
  saving = false,
  cleaning = false,
  invalid = false,
  status = 'Verifier off'
const available = () =>
  loaded && contextOk(window, process, require('node:path').dirname(__dirname), store, config)
let masking,
  maskingRevision = 0
const maskingConfig = () => maskingSettings.read(config, account(store.getState()))
const readPolicy = () => {
  try {
    return policy.read(config, account(store.getState()))
  } catch {
    return null
  }
}
const canStart = () => available() && !current && !blocked && !saving && !invalid && !!readPolicy()
function show(message) {
  status = message
  if (
    !loaded ||
    publishing ||
    typeof store?.dispatch !== 'function' ||
    typeof store?.getState !== 'function'
  )
    return
  publishing = true
  try {
    publish(store, displayState())
  } finally {
    publishing = false
  }
}
function warn(message) {
  try {
    require('views/services/alert').warn(L.statusText(message))
  } catch {
    show(message)
  }
}
function refresh(s) {
  if (!s || s !== current) return
  const c = s.conn
  if (blocked) return show('Protection unavailable. Reload poi.')
  if (s.lost && !c?.ready) return show(protectionLost)
  if (!c?.ready) return show(s.message || 'On · Waiting for the game')
  const settings = readPolicy()
  if (invalid || !settings)
    return show('On · Game requests will be canceled. Check your saved settings.')
  if (c.unresolved)
    return show('On · Waiting for confirmation from the game. Reload it if it stops responding.')
  if (c.hold?.waiting) return show('On · Waiting for game data to verify equipment')
  if (c.hold) return show('On · Check the warning on the game screen')
  if (c.fleet.refitting()) return show('On · Updating ship data')
  const sortie = c.fleet.sortieStatus(
    settings.SORT01,
    settings.skipTaiha22B,
    settings.damageControl
  )
  if (sortie) return show(() => L.sortie(sortie))
  if (!c.fleet.ready()) return show('On · Monitoring game requests (incomplete game data)')
  show(
    c.fleet.equipmentReady()
      ? 'On · Monitoring game requests'
      : 'On · Monitoring game requests (equipment inventory unverified)'
  )
}
function call(c, cmd, arg = null) {
  const args = [cmd, c.run, c.origin, cmd === 'start' ? targets : null, arg].map((x) =>
    JSON.stringify(x)
  )
  if (cmd === 'start') args.push(decodeFields.toString(), 'null', JSON.stringify(c.initializing))
  return c.frame.executeJavaScript(
    '(' + requestInterceptor.toString() + ')(' + args.join(',') + ')'
  )
}
function listen(list, obj, type, fn) {
  obj.addEventListener(type, fn)
  list.push(() => obj.removeEventListener(type, fn))
}
function clear(list) {
  for (const remove of list.splice(0))
    try {
      remove()
    } catch {}
}
function live(c) {
  return !!current && current.conn === c && c.ready
}
function valid(c) {
  if (!live(c) || !available() || selectView(window, store) !== c.view) return false
  const found = findFrame(c.view)
  return found?.frame === c.frame && found.origin === c.origin
}
function closePrompt(c) {
  clearTimeout(c.timer)
  c.hold = null
  c.overlay.clear()
}
function reportLoss(s) {
  if (s.lost || s !== current) return
  s.lost = true
  warn(protectionLost)
  // poi keeps lower-priority success messages in history during a sticky warning.
  s.recoveryAfter = now() + 3000
}
function announceRecovery() {
  try {
    require('views/services/alert').success(
      t('Request Verifier is monitoring game requests again.')
    )
  } catch {
    // The panel still shows the live status.
  }
}
function fault(c) {
  if (!live(c)) return
  diagnose('CONNECTION_FAULT', c.hold?.action?.action)
  const s = current
  reportLoss(s)
  disconnect(s, protectionLost, 'CONNECTION_FAULT')
  schedule(s, c)
}
// A long-pending wait command cannot detect a replaced client on an idle page.
// A recovery notice can bring the next probe forward, but never start a
// second one. Only a check begun after the sticky warning can announce it.
function monitor(c, recoveryAfter = null) {
  const timeout = 2000
  async function probe() {
    if (!live(c)) return
    try {
      if (!valid(c)) return fault(c)
      const started = now()
      c.probe = setTimeout(() => fault(c), timeout)
      const result = await call(c, 'health')
      if (!live(c)) return
      clearTimeout(c.probe)
      if (result !== 'OK' || now() - started >= timeout || !valid(c)) return fault(c)
      if (recoveryAfter !== null && started >= recoveryAfter) {
        recoveryAfter = null
        announceRecovery()
      }
      if (live(c)) scheduleProbe()
    } catch {
      fault(c)
    }
  }
  function scheduleProbe() {
    const delay = recoveryAfter === null ? 1000 : Math.min(1000, Math.ceil(recoveryAfter - now()))
    if (delay > 0) c.probe = setTimeout(probe, delay)
    else void probe()
  }
  scheduleProbe()
}
function send(c, cmd, arg) {
  try {
    Promise.resolve(call(c, cmd, arg)).then(
      (r) => {
        if (['FAULT', 'MISSING'].includes(r)) fault(c)
      },
      () => fault(c)
    )
  } catch {
    fault(c)
  }
}
function cancel(c, reason = 'CONTEXT_CHANGED') {
  if (!c?.hold) return
  const { id } = c.hold
  diagnose(reason, c.hold.action?.action)
  closePrompt(c)
  send(c, 'cancel', { id })
  refresh(current)
}
// Retain only a previously paired expedition projection. Never preserve a
// pending decision, a request, route evidence or general inventory authority.
function checkpoint(c) {
  try {
    if (live(c) && !c.hold && !c.unresolved) return c.fleet.checkpoint()
  } catch {} // Recovery is optional. Never prevent the ordinary reset.
  return null
}
function interrupt(c, reason) {
  const saved = ['NETWORK_ERROR', 'INVALID_RESULT'].includes(reason) ? checkpoint(c) : null
  c.initializing = false
  if (current) current.generation = (current.generation || 0) + 1
  cancel(c, 'CONTEXT_RESET')
  c.fleet.reset()
  if (saved) c.fleet.resume(saved)
  c.warningEvidence.reset(now(), reason)
  c.unresolved = false
  send(c, 'reset')
  refresh(current)
}
function decide(c, h, allow) {
  if (!live(c) || c.hold !== h) return
  try {
    if (!allow) return cancel(c, 'USER_CANCEL')
    if (
      now() >= h.until ||
      !valid(c) ||
      saving ||
      invalid ||
      policy.stamp(config, c.fleet.account()) !== h.policy ||
      c.fleet.assess(h.action, readPolicy(), c.initializing).stamp !== h.stamp ||
      (h.initialization && !c.initializing)
    )
      return cancel(c)
    c.fleet.retire(h.action)
    if (h.initialization) {
      diagnose('INITIALIZATION_DATA_UNAVAILABLE', h.action.action)
      warn(initializationWarning)
    }
    closePrompt(c)
    send(c, 'allow', { id: h.id })
    refresh(current)
  } catch {
    cancel(c)
  }
}
function hold(c, { id, fields: action }) {
  try {
    if (!valid(c) || saving || invalid || c.hold) throw Error('CONTEXT')
    const p = readPolicy()
    if (!p || !c.fleet.observe()) throw Error('CONTEXT')
    if (c.fleet.waitingForRead()) {
      const waiting = c.fleet.dismantleSelection(action)
      if (waiting) {
        // Keep the existing five-second handoff deadline. No verdict or
        // warning clock exists until all paired reads have completed.
        c.hold = { id, action, waiting, policy: JSON.stringify(p) }
        return refresh(current)
      }
    }
    const { state, verdict, stamp } = c.fleet.assess(action, p, c.initializing)
    const h = (c.hold = { state, action, id, stamp, policy: JSON.stringify(p), until: Infinity })
    if (verdict.kind === 'allow') return decide(c, h, true)
    // Only missing evidence in the first authenticated attachment qualifies.
    // Positive findings, invalid requests and operational faults retain their existing handling.
    if (
      c.initializing &&
      verdict.kind === 'confirm' &&
      verdict.status === 'UNKNOWN' &&
      verdict.severe.length === 0 &&
      !verdict.initializationRisk &&
      !verdict.presentationNotices?.some((n) =>
        ['ITEM_USE', 'ITEM_GOAL', 'ITEM_RIBBON'].includes(n.ruleId)
      )
    ) {
      h.initialization = true
      return decide(c, h, true)
    }
    if (verdict.kind !== 'confirm') throw Error('INVALID')
    const model = presentation(verdict, action, state, p)
    if (!model) throw Error('PRESENTATION')
    diagnose(
      'WARNING_ASSESSED',
      action.action,
      () => c.fleet.diagnosticRefresh(),
      verdict,
      () => c.warningEvidence.describe(state, c.initializing, now())
    )
    h.until = c.overlay.sync(c.view, c.run, [id, { model }], (run, n, choice) => {
      if (run === c.run && n === id) decide(c, h, choice)
    })
    const remaining = h.until - now()
    if (!Number.isFinite(remaining) || remaining <= 0 || remaining > 30000)
      throw Error('PRESENTATION')
    send(c, 'shown', { id, remaining })
    c.timer = setTimeout(() => {
      if (c.hold === h) cancel(c, 'CONFIRMATION_TIMEOUT')
    }, Math.max(0, h.until - now()))
    refresh(current)
  } catch (error) {
    const reason = ['CONTEXT', 'REFRESH', 'IDENTITY', 'INVALID', 'PRESENTATION'].includes(
      error?.message
    )
      ? error.message
      : 'ASSESSMENT_ERROR'
    diagnose(
      reason,
      action?.action,
      reason === 'REFRESH' ? () => c.fleet.diagnosticRefresh() : undefined
    )
    if (c.hold?.id === id) closePrompt(c)
    send(c, 'cancel', { id })
    if (error.message === 'REFRESH')
      warn('Game data is updating. Your previous choice no longer applies.')
    refresh(current)
  }
}
async function watch(c) {
  try {
    while (live(c)) {
      const raw = await call(c, 'wait')
      if (!live(c)) return
      const event = JSON.parse(raw)
      switch (event.type) {
        case 'hold':
          hold(c, event)
          break
        case 'ended':
          if (event.reason !== 'cancel') diagnose(event.reason, event.action, event.refresh)
          if (event.id === c.hold?.id) closePrompt(c)
          refresh(current)
          warn(cancelMessage)
          break
        case 'unresolved':
          diagnose('PREVIOUS_RESULT_MISSING')
          c.unresolved = true
          refresh(current)
          warn(
            'RV hasn’t received a result for the last request. Reload the game if it stops responding.'
          )
          break
        case 'refused':
          diagnose(event.reason, event.action, event.refresh)
          warn(cancelMessage)
          break
        case 'changing':
          if (event.at > c.lastResponse) c.fleet.changing()
          refresh(current)
          break
        case 'reset':
          interrupt(c, 'QUEUE_OVERFLOW')
          warn(cancelMessage)
          break
        case 'stop':
          diagnose(event.reason, event.action, event.refresh)
          c.ejected = event.removed === true
          return fault(c)
        default:
          throw Error()
      }
    }
  } catch {
    fault(c)
  }
}
function accountChanged(c) {
  c.initializing = false
  cancel(c, 'ACCOUNT_CHANGED')
  c.fleet.observe()
  c.warningEvidence.reset(now(), 'ACCOUNT_CHANGED')
  c.unresolved = false
  current.generation = (current.generation || 0) + 1
  send(c, 'reset')
  refresh(current)
}
function onEvent(kind, event) {
  const c = current?.conn,
    d = event?.detail
  if (!c?.ready && current) current.handover = null
  if (!c && current?.verified && !current.navigating) void reconcile(current)
  if (
    !c?.ready ||
    d?.method !== 'POST' ||
    typeof d.path !== 'string' ||
    !d.path.startsWith('/kcsapi/')
  )
    return
  try {
    if (!valid(c)) return fault(c)
    if (c.fleet.account() !== account(store.getState())) accountChanged(c)
    const delayed = c.hold?.waiting ? c.hold : null
    const advance =
      c.hold?.action?.action === ADVANCE && !delayed && passiveAdvanceRead(d.path) ? c.hold : null
    if (
      c.hold &&
      !advance &&
      (!delayed || kind !== 'response' || (d.path !== GEAR && !readPaths.includes(d.path)))
    )
      cancel(c, 'GAME_EVENT_CHANGED')
    const matched = c.fleet.ingest(kind, d, c.initializing && !current.lastReset)
    c.warningEvidence.record(kind, d.path, matched, now())
    // Keep the original deadline. A passive notification cannot grant consent
    // or replace the final recheck in decide().
    if (
      advance &&
      c.hold === advance &&
      ((kind === 'response' && !matched) ||
        policy.stamp(config, c.fleet.account()) !== advance.policy ||
        c.fleet.assess(advance.action, readPolicy(), c.initializing).stamp !== advance.stamp)
    )
      cancel(c, 'STATE_CHANGED')
    if (kind === 'response') {
      if (matched) reconcileCopies(c, d.path)
      c.lastResponse = now()
      const confirmed = matched && (d.path === PORT || Object.hasOwn(targets, d.path))
      if (matched && d.path === PORT) c.initializing = false
      if (confirmed) c.unresolved = false
      // Complete the exact exchange tracked by the bridge, including unfamiliar
      // path shapes. Only diagnostics need endpoint redaction.
      send(c, 'response', {
        path: d.path,
        at: c.lastResponse,
        confirmed,
        initializing: c.initializing,
        port: matched && d.path === PORT,
        inventory: matched && d.path === GEAR,
        deckReady: d.path === '/kcsapi/api_get_member/ship_deck' && c.fleet.deckReady(),
        pairReady:
          (d.path === '/kcsapi/api_get_member/ship_deck' ||
            d.path === '/kcsapi/api_req_sortie/battleresult' ||
            d.path === '/kcsapi/api_req_combined_battle/battleresult') &&
          c.fleet.pairReady(),
        resultReady:
          matched &&
          (d.path === '/kcsapi/api_req_sortie/battleresult' ||
            d.path === '/kcsapi/api_req_combined_battle/battleresult') &&
          c.fleet.resultReady(),
      })
      if (delayed && c.hold === delayed) {
        if (
          !matched ||
          delayed.waiting !== c.fleet.dismantleSelection(delayed.action) ||
          policy.stamp(config, c.fleet.account()) !== delayed.policy
        )
          return cancel(c, 'INVENTORY_REFRESH_UNVERIFIED')
        if (!c.fleet.waitingForRead()) {
          c.hold = null
          hold(c, { id: delayed.id, fields: delayed.action })
        }
      }
    }
    refresh(current)
  } catch {
    interrupt(c, 'EVENT_ERROR')
  }
}
function cancelRetry(s) {
  clearTimeout(s.retry?.timer)
  s.retry = null
}
function blockRecovery(message = 'Protection unavailable. Reload poi.') {
  if (blocked) return
  blocked = true
  if (current) cancelRetry(current)
  if (!loaded) return
  show(message)
  warn(message)
}
function frameGone(c) {
  try {
    return c.frame.isDestroyed?.() === true || c.frame.detached === true
  } catch {
    return false
  }
}
// A missing reply says nothing about whether the command ran. Never reuse
// the slot on timeout, even when the original promise eventually resolves.
async function ownershipCommand(c, cmd) {
  const limit = 5000
  const deadline = now() + limit
  let timer
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Missing frame reply')), limit)
    })
    const result = await Promise.race([call(c, cmd, cmd === 'start' ? deadline : null), timeout])
    if (now() >= deadline) throw Error('Late frame reply')
    return result
  } catch (error) {
    if (!frameGone(c)) blockRecovery()
    throw error
  } finally {
    clearTimeout(timer)
  }
}
function disconnect(s, message, reason = 'ATTACH_FAILED') {
  if (!s) return
  cancelRetry(s)
  const c = s.conn
  s.handover = null
  if (c) {
    s.lastReset = { at: now(), reason }
    if (reason === 'CONNECTION_FAULT' || reason === 'FRAME_CHANGED') {
      const saved = checkpoint(c)
      if (saved) s.handover = { saved, view: c.view, origin: c.origin }
    }
  }
  s.conn = null
  s.message = message
  if (c) {
    clearTimeout(c.probe)
    // Retire consent independently of whether the subsequent stop replies.
    if (c.hold) send(c, 'cancel', { id: c.hold.id })
    if (c.hold && loaded && !s.lost) warn(cancelMessage)
    c.ready = false
    closePrompt(c)
    c.fleet.reset()
    if (c.started) {
      const cleanup = async () => {
        try {
          if (c.ejected) return
          const started = await c.registration?.catch(() => null)
          if (['NO_AXIOS', 'FRAME', 'UNAVAILABLE'].includes(started)) return
          if ((await ownershipCommand(c, 'stop')) === 'STOPPED') return
        } catch {}
        if (!frameGone(c))
          blockRecovery(
            'Request Verifier couldn’t shut down cleanly. Reload poi before turning it back on.'
          )
      }
      retiring = cleanup()
    }
    if (s === current && message && !s.lost) warn(message)
  }
  refresh(s)
}
let retiring = Promise.resolve()
function schedule(s, target) {
  if (!s || s !== current || blocked || s.retry || (s.tries >= 10 && !s.lost)) return
  const retry = { frame: target?.frame, origin: target?.origin }
  s.retry = retry
  retry.timer = setTimeout(
    () => {
      if (s.retry !== retry) return
      s.retry = null
      s.tries++
      void reconcile(s)
    },
    s.tries >= 10 ? 5000 : 250
  )
}
// An explicit reset can supersede a frame loss before registration finishes.
// Update the pending trace as well as the next connection's diagnostic seed.
// Binding the first view is not a reset.
function recordGapReset(s, reason) {
  if (!s.attached) return
  const at = now()
  s.lastReset = { at, reason }
  s.conn?.warningEvidence.reset(at, reason)
}
function bindView(s, view) {
  if (s.view === view) return
  clear(s.viewListeners)
  disconnect(s, 'On · Waiting for the game', 'VIEW_CHANGED')
  s.view = view
  if (!view) return
  for (const name of ['did-start-navigation', 'render-process-gone', 'destroyed', 'close']) {
    listen(s.viewListeners, view, name, (e) => {
      if (
        name === 'did-start-navigation' &&
        (e?.isInPlace ||
          (e?.isMainFrame === false &&
            e.frameRoutingId !== s.conn?.frame?.routingId &&
            !s.conn?.frame?.detached))
      )
        return
      s.tries = 0
      s.navigating = true
      const cause = {
        'did-start-navigation': 'NAVIGATION',
        'render-process-gone': 'RENDERER_GONE',
        destroyed: 'DESTROYED',
        close: 'CLOSED',
      }
      if (!s.conn) recordGapReset(s, cause[name])
      disconnect(s, 'On · Waiting for the game to return', cause[name])
    })
  }
  for (const name of [
    'dom-ready',
    'did-finish-load',
    'did-frame-finish-load',
    'did-stop-loading',
    'did-navigate',
  ]) {
    listen(s.viewListeners, view, name, () => {
      s.navigating = false
      s.tries = 0
      cancelRetry(s)
      void reconcile(s)
    })
  }
}
async function reconcile(s) {
  if (s !== current || !s.verified || blocked) return
  if (!available()) {
    reportLoss(s)
    disconnect(s, 'Protection unavailable. Reload poi.', 'HOST_UNAVAILABLE')
    return
  }
  let attempt
  try {
    const view = selectView(window, store)
    bindView(s, view || uniqueView(window, store))
    if (s.navigating) return
    const found = view && findFrame(view)
    // Repeated store and game events must not move a same-frame deadline.
    if (s.retry) {
      if (s.retry.frame === found?.frame && s.retry.origin === found?.origin) return
      cancelRetry(s)
      s.tries = 0
    }
    if (s.conn && s.conn.frame === found?.frame && s.conn.origin === found.origin) return
    if (s.conn) disconnect(s, 'On · Waiting for the game screen to reload', 'FRAME_CHANGED')
    if (!found) {
      refresh(s)
      schedule(s)
      return
    }
    await retiring
    if (
      s !== current ||
      s.navigating ||
      s.conn ||
      blocked ||
      !available() ||
      selectView(window, store) !== view
    )
      return
    const checked = findFrame(view)
    if (checked?.frame !== found.frame || checked.origin !== found.origin) {
      schedule(s)
      return
    }
    const c = (s.conn = {
      ...found,
      view,
      run: randomUUID(),
      warningEvidence: createWarningEvidenceTrace(now(), s.since, s.lastReset),
      initializing:
        !s.attached &&
        !s.lost &&
        !!s.activationAccount &&
        s.activationAccount === account(store.getState()),
      fleet: createFleet(
        store,
        (path) => {
          // Record endpoint names only; never print URLs, query strings or payloads.
          try {
            const endpoint =
              path.length <= 85 &&
              /^\/kcsapi\/api_[a-z]+(?:_[a-z]+)*(?:[0-9]{1,2})?\/[a-z]+(?:_[a-z]+)*(?:[0-9]{1,2})?$/.test(
                path
              )
                ? path
                : 'UNCLASSIFIED'
            console.warn(
              `[Request Verifier] reason=UNRECOGNIZED_ENDPOINT endpoint=${endpoint} action=PASS_THROUGH`
            )
          } catch {}
        },
        () => performance.now()
      ),
      overlay: createOverlay(document, window),
      lastResponse: -1,
    })
    attempt = c
    s.attached = true
    c.started = true
    c.registration = ownershipCommand(c, 'start')
    const result = await c.registration
    if (s !== current || s.conn !== c) return
    if (result !== 'READY') {
      c.started = result === 'FAULT'
      s.conn = null
      s.handover = null
      s.lastReset = { at: now(), reason: 'ATTACH_FAILED' }
      reportLoss(s)
      s.message = protectionLost
      if (result === 'BUSY' || result === 'FAULT') {
        blocked = true
        s.message = 'On · Can’t intercept requests. Reload poi.'
        warn(s.message)
      } else schedule(s, c)
      return refresh(s)
    }
    const carry = s.handover
    s.handover = null
    if (carry && carry.view === view && carry.origin === c.origin) c.fleet.resume(carry.saved)
    c.ready = true
    if (!valid(c)) return fault(c)
    cancelRetry(s)
    s.tries = 0
    const recoveryAfter = s.lost ? s.recoveryAfter : null
    s.lost = false
    s.message = null
    refresh(s)
    if (!live(c)) return
    monitor(c, recoveryAfter)
    void watch(c)
  } catch {
    if (s !== current || (attempt && s.conn !== attempt)) return
    if (blocked) return disconnect(s)
    reportLoss(s)
    disconnect(s, 'On · Can’t connect to the game')
    schedule(s, attempt)
  }
}
// Only the player's switch writes this preference. Window teardown, manager
// disable and failed startup must never turn a saved On into a saved Off.
function saveEnabled(value) {
  clearTimeout(saveTimer)
  unsaved = null
  const delays = [100, 250, 500]
  function failed() {
    unsaved = value
    show(status)
    warn(
      t(
        'Couldn’t confirm that the {state} setting was saved. Restarting poi may restore the previous choice.',
        { state: value ? t('On') : t('Off') }
      )
    )
  }
  function check() {
    try {
      if (config.get(enabledKey, null) === value) return
    } catch {}
    if (delays.length) saveTimer = setTimeout(check, delays.shift())
    else failed()
  }
  try {
    config.set(enabledKey, value)
  } catch {
    return failed()
  }
  check()
  show(status)
}
function toggle() {
  if (current) {
    off()
    saveEnabled(false)
  } else if (canStart()) {
    void start()
    saveEnabled(true)
  }
}
function off() {
  const s = current
  current = null
  if (s) {
    clear(s.listeners)
    clear(s.viewListeners)
    disconnect(s)
  }
  show(blocked ? 'Reload poi before turning the verifier back on.' : 'Verifier off')
}
async function start() {
  const id = loadId
  if (!canStart() || !loaded || id !== loadId) return
  const activationAccount = account(store.getState())
  if (!loaded || id !== loadId) return
  const s = (current = {
    since: now(),
    listeners: [],
    viewListeners: [],
    tries: 0,
    verified: false,
    activationAccount,
  })
  show('On · Checking poi')
  try {
    if (!available()) throw Error()
    if (current !== s) return
    s.verified = true
    listen(s.listeners, window, 'unload', off)
    for (const kind of ['request', 'response'])
      listen(s.listeners, window, 'game.' + kind, (e) => onEvent(kind, e))
    const causes = {
      'game.start': 'GAME_START',
      'network.error': 'NETWORK_ERROR',
      'network.invalid.result': 'INVALID_RESULT',
    }
    for (const type of Object.keys(causes))
      listen(s.listeners, window, type, () => {
        s.handover = null
        if (s.conn?.ready) interrupt(s.conn, causes[type])
        else recordGapReset(s, causes[type])
        if (type === 'game.start') {
          s.navigating = false
          cancelRetry(s)
        }
        void reconcile(s)
      })
    const unsubscribe = store.subscribe(() => {
      if (current !== s || publishing) return
      // Any unobserved store activity during a connection gap disqualifies
      // the handover, even if an earlier dictionary later reappears.
      if (!s.conn?.ready) s.handover = null
      if (!available()) {
        reportLoss(s)
        disconnect(s, 'Protection unavailable. Reload poi.', 'HOST_UNAVAILABLE')
        return
      }
      const c = s.conn
      try {
        if (c?.ready) {
          if (c.fleet.account() !== account(store.getState())) accountChanged(c)
          const state = store.getState(),
            info = state?.info
          const refs = [
            state?.const,
            info?.basic,
            info?.ships,
            info?.equips,
            info?.fleets,
            info?.quests,
            info?.useitems,
            state?.sortie?.combinedFlag,
          ]
          if (c.hold || !c.refs || refs.some((v, i) => v !== c.refs[i])) {
            c.refs = refs
            c.fleet.observe()
          }
          if (c.hold?.waiting) {
            if (c.fleet.dismantleSelection(c.hold.action) !== c.hold.waiting)
              cancel(c, 'STATE_CHANGED')
          } else if (
            c.hold &&
            c.fleet.assess(c.hold.action, readPolicy(), c.initializing).stamp !== c.hold.stamp
          )
            cancel(c, 'STATE_CHANGED')
          refresh(s)
        }
      } catch {
        cancel(c)
      }
      if (!c || !c.ready || c.view !== selectView(window, store)) void reconcile(s)
    })
    if (typeof unsubscribe !== 'function') throw Error()
    s.listeners.push(unsubscribe)
    await reconcile(s)
    if (s === current && !s.conn?.ready && !s.lost && !blocked)
      warn(s.message || 'Request Verifier is waiting for the game.')
  } catch {
    if (current === s) {
      off()
      warn('Request Verifier couldn’t verify this poi installation.')
    }
  }
}
// Cleanup uses only a complete normal inventory for this account. If a panel
// save is in progress, re-read the current facts and preferences afterwards.
function reconcileCopies(c, path) {
  if (!live(c)) return
  const inventory = c.fleet.inventory(path)
  if (!inventory) return
  const { member } = inventory
  if (saving || cleaning) {
    c.deferred ??= new Set()
    c.deferred.add(path)
    return
  }
  const p = policy.read(config, member)
  if (!p) return
  const before = JSON.stringify(p)
  for (const key of ['shipCopies', 'gearCopies']) {
    const rows = inventory[key]
    if (!rows || !p[key].length) continue
    const byId = new Map(rows.map((row) => [row.id, row.master]))
    if (inventory.remodeled && key === 'shipCopies') {
      const copy = p[key].find((x) => x.id === inventory.remodeled)
      if (copy && byId.has(copy.id)) copy.master = byId.get(copy.id)
      continue
    }
    p[key] = p[key].filter((x) => byId.has(x.id))
    for (const copy of p[key]) copy.master = byId.get(copy.id)
  }
  if (JSON.stringify(p) === before) return
  void savePolicy(p, member, true)
}
async function savePolicy(draft, member, automatic = false) {
  if (saving || cleaning || !available() || member !== account(store.getState())) return 'BUSY'
  cleaning = automatic
  saving = !automatic
  if (!automatic) {
    cancel(current?.conn, 'SETTINGS_CHANGED')
    if (current?.conn?.ready) send(current.conn, 'policyChange')
    show('Checking saved settings…')
  }
  let result
  try {
    result = await policy.writeVerified(config, draft, member)
    if (
      result === 'SAVED' &&
      policy.stamp(config, member) !== JSON.stringify(policy.validate(draft))
    )
      result = 'READBACK_FAILED'
    if (!automatic) invalid = result !== 'SAVED'
    else if (result !== 'SAVED') warn('Couldn’t save your keep list.')
    if (current && member === account(store.getState())) {
      if (!automatic) current.conn?.fleet.settingsChanged()
      if (automatic && result === 'SAVED') current.generation = (current.generation || 0) + 1
    }
    return result
  } finally {
    saving = false
    cleaning = false
    const c = current?.conn
    if (c?.deferred) {
      const paths = c.deferred
      c.deferred = null
      if (result === 'SAVED') for (const path of paths) reconcileCopies(c, path)
    }
    if (current) refresh(current)
    else show('Verifier off')
  }
}
function displayState() {
  const supported = available(),
    checked = Boolean(current)
  const recovering = !current && supported && (invalid || !readPolicy())
  const display = !supported
    ? t('Unavailable in this environment')
    : saving
    ? t('Checking saved settings…')
    : recovering
    ? t('Check saved settings')
    : status === 'Verifier off'
    ? ''
    : L.statusText(status, true)
  return {
    checked,
    canArm: canStart(),
    recovering,
    supported,
    display,
    saving,
    cleaning,
    unsaved,
    generation: current?.generation ?? 0,
    connected: Boolean(current?.conn?.ready),
    maskingEnabled: maskingConfig()?.enabled === true,
    maskingRevision,
    maskingStatus: masking?.status() ?? 'Off',
    language: L.language(),
  }
}

function Panel() {
  const shared = useSelector(selectDisplay)
  const activeMember = useSelector(account)
  if (!window.isMain) return message(t('Open Request Verifier in the main poi window.'))
  const {
    supported,
    checked,
    canArm,
    recovering,
    display,
    unsaved,
    saving: busy,
    cleaning: pendingCleanup,
    // A disabled verifier receives no game notifications. Recheck persisted
    // preferences when the editor opens, including externally repaired records.
  } = current &&
  shared?.language &&
  shared.supported === available() &&
  shared.language === L.language()
    ? shared
    : displayState()
  if (!supported && !current)
    return message(t('Unavailable in this environment'), { role: 'status' })
  const session = current,
    c = session?.conn,
    generation = session?.generation
  const member = supported ? activeMember : null
  const editorCurrent = () =>
    current === session &&
    session?.generation === generation &&
    session?.conn === c &&
    available() &&
    member === account(store.getState())
  const owner = masking
  async function saveMasking(operation, edit = false) {
    if (!owner || owner !== masking) return false
    if (!available() || owner !== masking) return false
    const pending = operation()
    if (owner === masking) owner.sync(edit)
    const ok = await pending
    if (owner !== masking) return false
    maskingRevision++
    owner.sync()
    if (owner !== masking) return false
    show(status)
    return owner === masking && ok
  }
  return renderPanel({
    checked,
    canArm,
    canStop: checked,
    display,
    unsaved,
    recovering,
    supported,
    editorKey: [checked, c?.run, session?.generation, member].join('-'),
    saving: busy,
    cleaning: pendingCleanup,
    member,
    canSave: () => editorCurrent() && !saving && !cleaning && available(),
    onSave: (draft) => (editorCurrent() ? savePolicy(draft, member) : 'BUSY'),
    masking: maskingConfig(),
    maskingStatus: t(masking?.status() ?? 'Off'),
    maskingRetry: maskingSettings.canRetry(config),
    onMaskRetry: () => saveMasking(() => maskingSettings.retry(config)),
    onMaskSave: (value) =>
      saveMasking(() => maskingSettings.write(config, value), value?.enabled === true),
    onToggle: () => {
      if (session === current) toggle()
    },
  })
}
exports.pluginDidLoad = () => {
  if (loaded || window.isMain !== true) return
  loaded = true
  // A host callback can unload and start a successor within this same stack.
  const id = ++loadId
  const active = () => loaded && id === loadId
  const unsubscribe = L.listen(() => show(status))
  if (!active()) return unsubscribe?.()
  stopLanguage = unsubscribe
  show(status)
  if (!active()) return
  if (!available() || !active()) return
  policy.migrate(config)
  if (!active()) return
  const member = account(store.getState())
  if (!active()) return
  maskingSettings.migrate(config, member)
  if (!active()) return
  masking = createMasking({
    win: window,
    store,
    available,
    read: () => (active() ? maskingConfig() : null),
    onStatus: () => show(status),
    translate: t,
  })
  masking.sync()
  if (!active()) return
  migratePreference(config, enabledKey, previousEnabled)
  if (!active()) return
  migratePreference(config, hideLockedKey, previousHideLocked)
  if (!active()) return
  let enabled
  try {
    enabled = readPreference(config, enabledKey, previousEnabled, false)
  } catch {}
  if (!active()) return
  show(status)
  if (!active()) return
  if (enabled === true) {
    const ready = canStart()
    if (!active()) return
    if (ready) void start()
    else warn('Request Verifier is set to On but couldn’t start. Check your settings.')
  } else if (enabled !== false) {
    warn('Couldn’t read the saved setting. Request Verifier is off.')
  }
}
exports.pluginWillUnload = () => {
  maskingSettings.retire(config)
  const owner = masking
  masking = null
  owner?.close()
  loaded = false
  stopLanguage?.()
  stopLanguage = null
  clearTimeout(saveTimer)
  unsaved = null
  off()
}
exports.reactClass = Panel
