'use strict'
const { randomUUID } = require('node:crypto')
const { createMaskingFleet, account } = require('./fleet.cjs')
const { selectView, findFrame, uniqueView } = require('./host-check.cjs')
const { decodeFields, START, ADVANCE } = require('../bridge/request-interpreter.cjs')
const maskingFrame = require('../bridge/masking-frame.cjs')
const installMask = require('../bridge/leveling-mask.cjs')
const startPath = '/kcsapi/api_req_map/start',
  nextPath = '/kcsapi/api_req_map/next'
// Poi emits parsed POST fields after its reducer. Use only recognized structured fields.
function observedAction(d) {
  const action = d.path === startPath ? START : d.path === nextPath ? ADVANCE : null
  if (!action || !d.body || typeof d.body !== 'object' || Array.isArray(d.body)) return null
  const fields = new URLSearchParams()
  for (const [key, value] of Object.entries(d.body)) {
    if (typeof value !== 'string' && !Number.isSafeInteger(value)) return null
    fields.append(key, String(value))
  }
  // Authentication is supplied by the existing qualified Poi game event, not a token lookup.
  const decoded = decodeFields(
    action,
    fields,
    (v) => typeof v === 'string' && v.length > 0,
    (v) => typeof v === 'string' && v.length > 0
  )
  return decoded.valid ? decoded : null
}
function createMasking({ win, store, available, read, onStatus, translate }) {
  let enabled = false,
    conn = null,
    timer = null,
    view = null,
    listeners = [],
    viewListeners = [],
    unsubscribe,
    value = 'Off',
    editing = false,
    disposed = false
  const now = () => performance.timeOrigin + performance.now()
  const reported = new Set()
  function waiting(reason) {
    setStatus('Masking waiting for game data')
    if (reported.has(reason)) return
    reported.add(reason)
    try {
      console.warn('[Request Verifier] reason=MASK_WAITING stage=' + reason)
    } catch {}
  }
  const setStatus = (s) => {
    if (s !== value) {
      value = s
      onStatus()
    }
  }
  const listen = (list, obj, name, fn) => {
    obj.addEventListener(name, fn)
    list.push(() => obj.removeEventListener(name, fn))
  }
  const clear = (list) => {
    for (const remove of list.splice(0)) remove()
  }
  function command(c, cmd, rule) {
    const args = [cmd, c.run, c.origin, ++c.seq, now() + c.offset + 1500, rule].map(JSON.stringify)
    if (cmd === 'update' && !c.ready) args.push(installMask.toString())
    try {
      return Promise.resolve(
        c.frame.executeJavaScript('(' + maskingFrame.toString() + ')(' + args.join(',') + ')')
      )
    } catch {
      return Promise.resolve('WAITING')
    }
  }
  async function alignClock(c) {
    // Bound the sample to this exact frame and sequence. Using the end of
    // the round trip can only shorten the next lease. Never replay a rule.
    const start = now()
    const seq = c.seq + 1
    const sample = await command(c, 'clock', null).catch(() => null)
    const end = now()
    if (conn !== c || seq !== c.seq) return
    if (!Number.isFinite(sample) || end < start || end - start > 250) return waiting('CLOCK')
    c.offset = sample - end
    update(read(), null, null, false)
  }
  function detach() {
    const c = conn
    conn = null
    if (c) {
      c.fleet.reset()
      void command(c, 'stop', null).catch(() => {})
    }
  }
  function reset() {
    detach()
    setStatus('Masking waiting for game data')
  }
  function bind(v) {
    if (view === v) return
    clear(viewListeners)
    detach()
    view = v
    if (!v) return
    for (const name of ['did-start-navigation', 'render-process-gone', 'destroyed', 'close'])
      listen(viewListeners, v, name, reset)
  }
  function reconcile(p) {
    if (!enabled || disposed || !available() || (!editing && p?.enabled !== true)) {
      detach()
      return null
    }
    const v = selectView(win, store)
    bind(v || uniqueView(win, store))
    const found = v && findFrame(v)
    if (!found) {
      detach()
      return null
    }
    if (!conn || conn.frame !== found.frame || conn.origin !== found.origin) {
      detach()
      conn = {
        ...found,
        run: randomUUID(),
        seq: 0,
        offset: 0,
        fleet: createMaskingFleet(store),
        member: account(store.getState()),
        ready: false,
      }
    }
    if (conn.member !== account(store.getState())) {
      conn.fleet.reset()
      conn.member = account(store.getState())
    }
    return conn
  }
  function update(p = read(), kind, detail, mayAlign = true) {
    const c = reconcile(p)
    if (!c) {
      if (enabled) waiting(view ? 'FRAME' : 'VIEW')
      return
    }
    if (kind) {
      try {
        if (kind === 'request') {
          const action = observedAction(detail)
          if (action) c.fleet.retire(action)
        }
        c.fleet.ingest(kind, detail)
      } catch {
        c.fleet.reset()
      }
    }
    const rule = !editing && p?.enabled === true ? c.fleet.leveling({ leveling: p }) : null
    const displayRule = rule?.retreat ? { ...rule, retreatText: translate('Retreat only') } : rule
    const seq = c.seq + 1
    void command(c, 'update', displayRule).then(
      (r) => {
        if (conn !== c || seq !== c.seq) return
        const reinstall = c.ready && r === 'NEED_INSTALL'
        c.ready = r === 'READY'
        if (reinstall) return update()
        if (c.ready) return setStatus('Masking monitoring (no request interception)')
        if (r === 'STALE' && mayAlign) return alignClock(c)
        waiting(['STALE', 'BUSY', 'FRAME'].includes(r) ? r : 'INSTALL')
      },
      () => {
        if (conn === c && seq === c.seq) {
          c.ready = false
          waiting('EXECUTION')
        }
      }
    )
  }
  function event(kind, e) {
    const d = e.detail
    if (d?.method !== 'POST' || typeof d.path !== 'string' || !d.path.startsWith('/kcsapi/')) return
    update(read(), kind, d)
  }
  function stop() {
    editing = false
    enabled = false
    reported.clear()
    clearInterval(timer)
    timer = null
    clear(listeners)
    clear(viewListeners)
    view = null
    unsubscribe?.()
    unsubscribe = null
    detach()
    setStatus('Off')
  }
  function sync(edit = false) {
    // A live edit suspends shields until readback. Keep following the route so
    // a confirmed edit does not require another departure or port visit.
    editing = edit === true && enabled && !disposed
    if (editing) return update(null)
    const p = !disposed && available() ? read() : null
    if (p?.enabled !== true) {
      stop()
      return
    }
    if (!enabled) {
      enabled = true
      for (const kind of ['request', 'response'])
        listen(listeners, win, 'game.' + kind, (e) => event(kind, e))
      for (const name of ['game.start', 'network.error', 'network.invalid.result'])
        listen(listeners, win, name, reset)
      listen(listeners, win, 'unload', stop)
      unsubscribe = store.subscribe(() => {
        if (conn && conn.member !== account(store.getState())) {
          reset()
          update()
        }
      })
      timer = setInterval(update, 400)
    }
    update(p)
  }
  return {
    sync,
    close: () => {
      disposed = true
      stop()
    },
    status: () => value,
  }
}
module.exports = { createMasking, observedAction }
