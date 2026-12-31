'use strict'
// Only DOM input masking and read-only scene inspection; no Axios or request API.
module.exports = function maskingFrame(command, run, origin, seq, deadline, rule, installMask) {
  const key = Symbol.for('poi-plugin-request-verifier.sortie-masking.v1')
  const now = () => performance.timeOrigin + performance.now()
  if (location.origin !== origin || location.pathname !== '/kcs2/index.php') return 'FRAME'
  // Clock sampling is read-only and cannot create or renew a mask.
  if (command === 'clock') return now()
  const retiredKey = Symbol.for('poi-plugin-request-verifier.sortie-masking.retired.v1')
  const retired = window[retiredKey] ?? (window[retiredKey] = new Map())
  for (const [id, until] of retired) if (until <= now()) retired.delete(id)
  const prior = window[key]
  if (command === 'stop') {
    retired.set(run, now() + 2500)
    if (retired.size > 32) retired.delete(retired.keys().next().value)
    if (prior?.run === run) prior.close()
    return 'STOPPED'
  }
  if (retired.has(run)) return 'STALE'
  if (!Number.isFinite(deadline) || deadline <= now() || deadline > now() + 2000) return 'STALE'
  if (prior?.run === run && prior.deadline > now()) {
    if (seq <= prior.seq) return 'STALE'
    prior.seq = seq
    prior.deadline = deadline
    const changed = JSON.stringify(prior.rule) !== JSON.stringify(rule)
    prior.rule = rule
    if (changed) prior.refresh?.()
    return 'READY'
  }
  if (prior) {
    if (prior.deadline > now()) return 'BUSY'
    prior.close()
  }
  // A compact heartbeat cannot create a new guard in an expired or replaced frame.
  if (typeof installMask !== 'function') return 'NEED_INSTALL'
  const slot = { run, seq, deadline, rule, close: null }
  const live = () => window[key] === slot && now() < slot.deadline
  let remove, timer
  const close = () => {
    clearInterval(timer)
    window.removeEventListener('pagehide', close)
    remove?.()
    if (window[key] === slot) delete window[key]
  }
  slot.close = close
  window[key] = slot
  try {
    remove = installMask(window, () => slot.rule, live)
    if (typeof remove !== 'function') {
      close()
      return 'WAITING'
    }
    slot.refresh = remove.refresh
    window.addEventListener('pagehide', close)
    timer = setInterval(() => {
      if (!live()) close()
    }, 100)
    return 'READY'
  } catch {
    close()
    return 'WAITING'
  }
}
