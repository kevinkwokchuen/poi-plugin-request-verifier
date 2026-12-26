'use strict'

// The original config, headers, opaque fields and cancellation handle stay here.
function requestInterceptor(
  command,
  run,
  origin,
  targets,
  arg,
  decode,
  installMask,
  initializing = false
) {
  const key = Symbol.for('poi-plugin-request-verifier')
  if (command !== 'start') {
    const slot = window[key]
    return slot?.receive?.(run, command, arg) ?? 'MISSING'
  }
  if (location.origin !== origin || location.pathname !== '/kcs2/index.php') return 'FRAME'
  // A queued start can execute after the renderer has retired the attempt.
  if (arg != null && (!Number.isFinite(arg) || performance.timeOrigin + performance.now() >= arg))
    return 'UNAVAILABLE'
  // Reject an existing interceptor, including one still present from an older version.
  if (
    key in window ||
    Symbol.for('poi-plugin-rv-axios02') in window ||
    Symbol.for('poi-plugin-rv-axios01') in window
  )
    return 'BUSY'
  const client = window.axios
  const manager = client?.interceptors?.request
  const Cancel = client?.Cancel
  if (
    typeof manager?.use !== 'function' ||
    typeof manager.eject !== 'function' ||
    typeof manager.forEach !== 'function' ||
    typeof Cancel !== 'function' ||
    typeof window.addEventListener !== 'function' ||
    typeof window.removeEventListener !== 'function'
  )
    return 'NO_AXIOS'

  const use = manager.use,
    eject = manager.eject,
    forEach = manager.forEach
  const now = () => performance.timeOrigin + performance.now()
  const resultRead = (path) =>
    path === '/kcsapi/api_req_sortie/battleresult' ||
    path === '/kcsapi/api_req_combined_battle/battleresult'
  const shipDeck = '/kcsapi/api_get_member/ship_deck'
  const advancePath = (path) => resultRead(path) || path === shipDeck
  const refreshPair = (a, b) =>
    (resultRead(a) && b === shipDeck) || (a === shipDeck && resultRead(b))
  const refreshKind = (read) => {
    if (read?.paired) return 'BATTLE_RESULT_AND_SHIP_DECK'
    const path = read?.path
    if (resultRead(path)) return 'BATTLE_RESULT'
    if (path === '/kcsapi/api_get_member/ship_deck') return 'SHIP_DECK'
    if (path === '/kcsapi/api_get_member/slot_item') return 'EQUIPMENT_LIST'
    if (path === '/kcsapi/api_get_member/require_info') return 'REQUIRE_INFO'
    if (path === '/kcsapi/api_get_member/ship3') return 'SHIP_DETAILS'
    if (path === '/kcsapi/api_port/port') return 'PORT'
    return path ? 'OTHER_REFRESH' : 'NONE'
  }
  const queue = []
  let id,
    registered = false,
    sequence = 0,
    pending = null,
    waiter = null,
    active = true,
    flight = null,
    receipt,
    refresh = []
  let clearMask
  function clearLeveling() {
    clearMask?.()
    clearMask = null
  }
  function received() {
    clearTimeout(receipt)
    flight = null
  }
  // Axios IDs are opaque. Verify the actual registered function through
  // the manager's enumeration rather than relying on a handler-array index.
  function registrations() {
    try {
      let count = 0
      forEach.call(manager, (h) => {
        if (h?.fulfilled === intercept) count++
      })
      return count
    } catch {
      return -1
    }
  }
  function same() {
    try {
      return (
        manager.use === use &&
        manager.eject === eject &&
        manager.forEach === forEach &&
        window[key] === slot &&
        window.axios === client &&
        client.interceptors?.request === manager &&
        client.Cancel === Cancel &&
        location.origin === origin &&
        location.pathname === '/kcs2/index.php' &&
        registrations() === 1
      )
    } catch {
      return false
    }
  }

  function emit(event) {
    if (waiter) {
      const fn = waiter
      waiter = null
      fn(JSON.stringify(event))
    } else if (queue.length < 8) queue.push(event)
    else {
      queue.length = 0
      queue.push({ type: 'reset' })
    }
  }
  function route(config) {
    if (config.method?.toLowerCase() !== 'post') return null
    const url = config.url
    if (typeof url !== 'string') throw Error()
    let full = url
    if (config.baseURL && !/^([a-z][a-z0-9+.-]*:)?\/\//i.test(url))
      full = config.baseURL.replace(/\/+$/, '') + '/' + url.replace(/^\/+/, '')
    const dest = new URL(full, location.href)

    if (dest.origin !== origin || !dest.pathname.startsWith('/kcsapi/')) return null
    const path = dest.pathname
    if (!Object.hasOwn(targets, path)) return { path }
    if (dest.search || dest.hash || dest.username || dest.password || config.params != null)
      throw Error()
    return { path, action: targets[path] }
  }
  function inspect(config, action) {
    const data = config.data
    const p =
      typeof data === 'string' && data.length <= 16384
        ? new URLSearchParams(data)
        : (typeof FormData === 'function' && data instanceof FormData) ||
          data instanceof URLSearchParams
        ? data
        : null
    if (!p) throw Error()
    const entries = []
    for (const [k, v] of p.entries()) {
      if (
        entries.length >= 24 ||
        k.length > 64 ||
        typeof v !== 'string' ||
        !v.length ||
        v.length > 4096
      )
        throw Error()
      entries.push([k, v])
    }
    const fields = decode(action, p, Boolean, Boolean)
    if (!fields.valid) throw Error()
    return {
      fields,
      signature: JSON.stringify([
        config.method,
        config.url,
        config.baseURL,
        config.headers,
        entries,
      ]),
    }
  }
  function settle(choice, explanation = choice) {
    const h = pending
    if (!h) return 'STALE'
    pending = null
    clearTimeout(h.alarm)
    const c = h.config
    let reason
    try {
      h.signal?.removeEventListener?.('abort', h.abort)
      h.token?.unsubscribe?.(h.abort)
      reason = c.cancelToken?.reason
      if (reason || c.signal?.aborted) choice = explanation = 'CANCELLED'
      if (
        choice === 'allow' &&
        (!active ||
          !same() ||
          refresh.length ||
          h.path !== route(c)?.path ||
          c.data !== h.data ||
          c.cancelToken !== h.token ||
          c.signal !== h.signal ||
          c.adapter !== h.adapter ||
          inspect(c, h.fields.action).signature !== h.signature ||
          now() >= h.until)
      ) {
        choice = 'CHANGED'
        explanation = 'REQUEST_CHANGED'
      }
    } catch {
      choice = 'CHANGED'
      explanation = 'REQUEST_CHANGED'
    }
    if (choice === 'allow') {
      flight = { path: h.path, at: now() }
      // Missing confirmation is not clearance. Wait for an observed result,
      // a corroborated return to port or a context reset, without retrying.
      receipt = setTimeout(() => {
        if (flight) emit({ type: 'unresolved' })
      }, 15000)
      h.resolve(c)
    } else {
      h.reject(reason || new Cancel('RV request cancelled'))
      const code =
        choice === 'TIMEOUT'
          ? h.advanceRead
            ? 'ADVANCE_REFRESH_TIMEOUT'
            : h.shown
            ? 'CONFIRMATION_TIMEOUT'
            : 'HANDOFF_TIMEOUT'
          : explanation
      emit({
        type: 'ended',
        id: h.id,
        action: h.fields.action,
        reason: code,
        refresh: refreshKind(refresh[0] ?? h.advanceRead),
      })
    }
    return choice
  }
  function arm(h, until) {
    clearTimeout(h.alarm)
    h.until = until
    h.alarm = setTimeout(() => {
      if (pending === h) settle('TIMEOUT')
    }, Math.max(0, until - now()))
  }
  function intercept(config) {
    let target
    try {
      target = route(config)
    } catch {
      target = { action: 'INVALID' }
    }
    if (!target) return config
    if (!target.action) {
      // A changing game context invalidates an outstanding choice.
      const overlap =
        refresh.length === 1 && !refresh[0].paired && refreshPair(refresh[0].path, target.path)
      if (
        pending &&
        !(pending.advanceRead && overlap) &&
        !['/kcsapi/api_get_member/material', '/kcsapi/api_get_member/ndock'].includes(target.path)
      )
        settle('CHANGED', 'OTHER_REQUEST_STARTED')
      if (
        active &&
        (target.path === '/kcsapi/api_port/port' ||
          target.path.startsWith('/kcsapi/api_req_') ||
          [
            '/kcsapi/api_get_member/require_info',
            '/kcsapi/api_get_member/slot_item',
            '/kcsapi/api_get_member/ship3',
            '/kcsapi/api_get_member/ship_deck',
          ].includes(target.path))
      ) {
        const entry = { path: target.path, at: now(), paired: !!overlap }
        if (overlap) {
          refresh[0].paired = true
          refresh.push(entry)
        } else refresh = [entry]
        emit({ type: 'changing', at: entry.at })
      }
      return config
    }
    let refusal = 'INVALID_REQUEST'
    const refuse = (reason) => {
      refusal = reason
      throw Error()
    }
    try {
      // The game can issue Advance before Poi delivers the battle result or
      // ship_deck notification. Keep only the original request pending until
      // that exact exchange has a committed current-visit update.
      const advanceRead =
        target.action === 'SORTIE_ADVANCE' &&
        refresh.length > 0 &&
        refresh.every((read) => advancePath(read.path))
      const inventoryRead =
        target.action === 'GEAR_DISPOSAL' &&
        refresh.length === 1 &&
        refresh[0].path === '/kcsapi/api_get_member/slot_item'
      const initialRead = initializing === true && refresh.length > 0
      if (!active || !same()) refuse('INTERCEPTOR_UNAVAILABLE')
      if (flight) refuse('PREVIOUS_REQUEST_UNCONFIRMED')
      if (refresh.length && !inventoryRead && !advanceRead && !initialRead)
        refuse('REFRESH_PENDING')
      if (queue.length >= 6) refuse('EVENT_QUEUE_BUSY')
      if (pending) {
        settle('OVERLAP')
        refuse('DUPLICATE_REQUEST')
      }
      const { fields, signature } = inspect(config, target.action)
      return new Promise((resolve, reject) => {
        const h = (pending = {
          advanceRead: advanceRead ? refresh[0] : null,
          initialRead,
          fields,
          signature,
          config,
          resolve,
          reject,
          id: ++sequence,
          path: target.path,
          data: config.data,
          token: config.cancelToken,
          signal: config.signal,
          adapter: config.adapter,
        })
        h.abort = () => {
          if (pending === h) settle('CANCELLED')
        }
        // Short handoff watchdog only. A displayed warning gets its own clock.
        arm(h, now() + 5000)
        try {
          h.signal?.addEventListener?.('abort', h.abort, { once: true })
          h.token?.subscribe?.(h.abort)
          if (h.signal?.aborted || h.token?.reason) h.abort()
          if (pending === h && !h.advanceRead && !h.initialRead)
            emit({ type: 'hold', id: h.id, fields })
        } catch {
          h.abort()
        }
      })
    } catch {
      if (active)
        emit({
          type: same() ? 'refused' : 'stop',
          reason: refusal,
          action: target.action,
          refresh: refreshKind(refresh[0]),
        })
      throw config.cancelToken?.reason || new Cancel('RV unavailable or duplicate')
    }
  }
  function stop() {
    active = false
    clearLeveling()
    received()
    if (pending) settle('STOPPED')
    window.removeEventListener('pagehide', stop)
    try {
      const count = registrations()
      // Unobservable or ambiguous ownership is a fault, not permission to eject.
      if (count < 0 || count > 1) throw Error()
      // Avoid ejecting a stale ID after an external removal.
      if (Number.isSafeInteger(id) && id >= 0 && count === 1) eject.call(manager, id)
      // Failed or unobservable registration is not proof of safe cleanup.
      if (!registered || registrations() !== 0) throw Error()
      if (window[key] === slot) delete window[key]
      emit({ type: 'stop', removed: true })
      return 'STOPPED'
    } catch {
      emit({ type: 'stop', removed: false })
      return 'FAULT'
    }
  }
  function receive(cmd, arg) {
    if (cmd === 'stop') return stop()
    // A lost manager must never prevent rejection of our own pending request.
    if (cmd === 'cancel' && pending && pending.id === arg?.id) return settle('cancel')
    if (!active || !same()) return 'FAULT'
    if (cmd === 'health') return 'OK'
    if (cmd === 'leveling') {
      clearLeveling()
      if (arg && installMask) clearMask = installMask(window, arg, () => active && same())
      return 'OK'
    }
    if (cmd === 'wait') {
      if (queue.length) return JSON.stringify(queue.shift())
      if (waiter) return 'FAULT'
      return new Promise((resolve) => {
        waiter = resolve
      })
    }
    if (cmd === 'policyChange') {
      if (pending?.advanceRead || pending?.initialRead) settle('CHANGED', 'SETTINGS_CHANGED')
      return 'OK'
    }
    if (cmd === 'response') {
      if (arg.initializing === false) initializing = false
      const index = refresh.findIndex((read) => arg.at >= read.at && arg.path === read.path)
      if (arg.port && index < 0 && refresh.length && arg.at >= refresh[0].at) {
        if (pending?.initialRead) settle('CHANGED', 'CONTEXT_RESET')
        else if (pending?.advanceRead) settle('ADVANCE_REFRESH_UNVERIFIED')
        else if (
          pending &&
          refresh[0].path === '/kcsapi/api_get_member/slot_item' &&
          !arg.inventory
        )
          settle('CHANGED', 'INVENTORY_REFRESH_UNVERIFIED')
        refresh = []
      } else if (index >= 0) {
        const [read] = refresh.splice(index, 1)
        if (
          pending &&
          !pending.initialRead &&
          read.path === '/kcsapi/api_get_member/slot_item' &&
          !arg.inventory
        )
          settle('CHANGED', 'INVENTORY_REFRESH_UNVERIFIED')
        const h = pending
        if (h?.initialRead && !refresh.length) {
          if (!initializing || arg.initializing !== true || now() >= h.until)
            settle('CHANGED', 'CONTEXT_RESET')
          else {
            h.initialRead = false
            h.advanceRead = null
            emit({ type: 'hold', id: h.id, fields: h.fields })
          }
        } else if (h?.advanceRead && !refresh.length) {
          const ready = read.paired
            ? arg.pairReady === true
            : h.advanceRead === read &&
              (resultRead(read.path) ? arg.resultReady === true : arg.deckReady === true)
          if (!ready || now() >= h.until) settle('ADVANCE_REFRESH_UNVERIFIED')
          else {
            h.advanceRead = null
            emit({ type: 'hold', id: h.id, fields: h.fields })
          }
        }
      }
      if (
        flight &&
        arg.confirmed &&
        arg.at >= flight.at &&
        (arg.path === flight.path || arg.path === '/kcsapi/api_port/port')
      )
        received()
      return 'OK'
    }
    if (cmd === 'reset') {
      initializing = false
      clearLeveling()
      if (pending) settle('CHANGED', 'CONTEXT_RESET')
      received()
      refresh = []
      return 'OK'
    }
    if (!pending || pending.id !== arg?.id) return 'STALE'
    if (pending.advanceRead || pending.initialRead) return settle('CHANGED', 'REFRESH_PENDING')
    if (now() >= pending.until) return settle('TIMEOUT')
    if (cmd === 'shown') {
      if (
        pending.shown ||
        !Number.isFinite(arg.until) ||
        arg.until > now() + 30000 ||
        arg.until <= now()
      )
        return settle('CHANGED', 'INVALID_WARNING_STATE')
      pending.shown = true
      arm(pending, arg.until)
      return 'OK'
    }
    return settle(cmd === 'allow' ? 'allow' : 'cancel')
  }
  if (registrations() !== 0) return 'NO_AXIOS'
  const slot = Object.freeze({
    receive: (token, cmd, arg) => (token === run ? receive(cmd, arg) : 'MISSING'),
  })
  Object.defineProperty(window, key, { value: slot, configurable: true })
  try {
    id = manager.use(intercept)
    if (!Number.isSafeInteger(id) || id < 0 || !same()) throw Error()
    registered = true
    window.addEventListener('pagehide', stop, { once: true })
    return 'READY'
  } catch {
    return stop() === 'STOPPED' ? 'UNAVAILABLE' : 'FAULT'
  }
}
module.exports = requestInterceptor
