'use strict'
const { t } = require('../locale.cjs')
// Host-renderer overlay, independent of the selected plugin tab. No guest DOM access.
const CSS = `
webview.rv-warning-obscured{filter:blur(7px)!important;clip-path:inset(0)!important;pointer-events:none!important}
.rv-warning-overlay{position:fixed;z-index:2147483000;display:grid;place-items:center;padding:16px;background:rgb(10 17 24 / .57);font:14px/1.45 "Segoe UI","Yu Gothic UI",sans-serif;color:#f3f5f8;box-sizing:border-box;overflow:hidden;isolation:isolate}
.rv-warning-overlay *{box-sizing:border-box}
.rv-warning-overlay .rv-dialog{width:min(100%,410px);max-height:100%;overflow:auto;overscroll-behavior:contain;background:#252c35;color:#f3f5f8;border-radius:13px;border:1px solid #4b5765;box-shadow:0 16px 40px #0008;padding:21px 22px 17px;text-align:center}
.rv-warning-overlay .rv-icon{display:inline-grid;place-items:center;height:44px;width:44px;background:#513e25;color:#f6bd59;border-radius:11px;font-size:27px;font-weight:600;margin:0 0 11px}
.rv-warning-overlay h2{font:600 20px/1.3 "Segoe UI","Yu Gothic UI",sans-serif;margin:0;color:#f3f5f8}
.rv-warning-overlay p{margin:8px 0 0;overflow-wrap:anywhere}
.rv-warning-overlay .rv-lede{color:#c9d3dd;font-size:14px}
.rv-warning-overlay .rv-supplies{width:100%;border-collapse:separate;border-spacing:0;background:#1e252d;border:1px solid #3c4754;border-radius:7px;margin:14px 0 12px;font-size:13px;text-align:left}
.rv-warning-overlay .rv-supplies :is(th,td){padding:7px 9px;font-weight:600;overflow-wrap:anywhere}
.rv-warning-overlay .rv-supplies thead th{color:#b9c9d9;font-size:12px}
.rv-warning-overlay .rv-supplies tbody :is(th,td){border-top:1px solid #3c4754}
.rv-warning-overlay .rv-supplies tr>:not(:first-child){text-align:right;width:26%;font-variant-numeric:tabular-nums;white-space:nowrap}
.rv-warning-overlay .rv-supplies td{color:#c6d0db}
.rv-warning-overlay .rv-supplies td.rv-short{color:#f6bd59}
.rv-warning-overlay .rv-risk{color:#c6d0db;font-size:13px;text-align:left;margin-bottom:15px}
.rv-warning-overlay .rv-evidence{margin:12px 0 15px;padding:10px 12px;border:1px solid #3c4754;border-radius:7px;background:#1e252d;color:#c9d3dd;text-align:left;font-size:13px;overflow-wrap:anywhere}
.rv-warning-overlay .rv-dialog:has(.rv-selection){display:flex;flex-direction:column;min-height:0}
.rv-warning-overlay .rv-dialog:has(.rv-selection)>*{flex-shrink:0}
.rv-warning-overlay .rv-dialog:has(.rv-selection)>#rv-warning-body{flex-shrink:1;min-height:85px;overflow-y:auto;overscroll-behavior:contain}
.rv-warning-overlay .rv-selection{padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid #3c4754}
.rv-warning-overlay .rv-selection strong{display:block;font-size:12px;color:#a9bacb;margin:4px 0}
.rv-warning-overlay .rv-selection .rv-disposition{margin-top:8px;color:#f6bd59}
.rv-warning-overlay .rv-selection div{color:#f3f5f8;overflow-wrap:anywhere}
.rv-warning-overlay .rv-evidence summary{cursor:pointer}
.rv-warning-overlay .rv-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:9px;width:100%}
.rv-warning-overlay button{font:600 13px/1.35 "Segoe UI",sans-serif;border-radius:6px;padding:9px 14px;cursor:pointer;box-shadow:none;text-transform:none}
.rv-warning-overlay .rv-proceed{background:#333d49;color:#e0e6ed;border:1px solid #576373}
.rv-warning-overlay .rv-cancel{color:#fff;background:#3977c9;border:1px solid #689ce3;min-width:0}.rv-warning-overlay .rv-actions button{width:100%;min-width:0}.rv-warning-overlay .rv-reload{font-size:12px;color:#c9d3dd;margin:12px 0 0;text-align:left}
.rv-warning-overlay .rv-cancel:hover{background:#4b8be5}
.rv-warning-overlay .rv-proceed:hover{background:#435063}
.rv-warning-overlay button:focus-visible,.rv-warning-overlay summary:focus-visible{outline:2px solid #b6d5ff;outline-offset:2px}
.rv-warning-overlay .rv-time{color:#dce6f0;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;margin-top:12px}.rv-warning-overlay .rv-time.rv-urgent{color:#f6bd59}.rv-warning-overlay button:disabled{opacity:.5;cursor:default}
.rv-warning-overlay.rv-compact{padding:9px}
.rv-warning-overlay.rv-compact .rv-dialog{padding:15px}
.rv-warning-overlay.rv-compact .rv-supplies :is(th,td){padding:6px 5px}
.rv-warning-overlay.rv-compact .rv-actions{gap:6px}
.rv-warning-overlay.rv-compact .rv-cancel{min-width:0}
@keyframes rv-dialog-enter{from{opacity:0;transform:scale(.58)}to{opacity:1;transform:scale(1)}}
@keyframes rv-scrim-enter{from{background-color:transparent}to{background-color:rgb(10 17 24 / .57)}}
@keyframes rv-dialog-exit{from{opacity:1;transform:scale(1)}to{opacity:0;transform:scale(.58)}}
@keyframes rv-scrim-exit{from{background-color:rgb(10 17 24 / .57)}to{background-color:transparent}}
.rv-warning-overlay{animation:rv-scrim-enter 280ms ease-out both}
.rv-warning-overlay .rv-dialog{animation:rv-dialog-enter 280ms cubic-bezier(.25,.85,.35,1.05) both}
.rv-warning-overlay.rv-retiring{pointer-events:none!important;animation:rv-scrim-exit 200ms ease-in both}
.rv-warning-overlay.rv-retiring .rv-dialog{animation:rv-dialog-exit 200ms ease-in both}
@media(prefers-reduced-motion:reduce){.rv-warning-overlay,.rv-warning-overlay .rv-dialog,.rv-warning-overlay.rv-retiring,.rv-warning-overlay.rv-retiring .rv-dialog{animation:none!important}}
`
function createOverlay(doc, win) {
  let active = null,
    retiring = null
  const node = (tag, cls, text) => {
    const x = doc.createElement(tag)
    if (cls) x.className = cls
    if (text !== undefined) x.textContent = text
    return x
  }
  function discardRetiring() {
    const r = retiring
    if (!r) return
    retiring = null
    win.clearTimeout(r.timer)
    r.root.remove()
    r.style.remove()
  }
  function clear(animate = false) {
    if (!animate) discardRetiring()
    const a = active
    if (!a) return
    active = null
    if (a.interval !== null) win.clearInterval(a.interval)
    a.resize?.disconnect()
    win.removeEventListener('resize', layout)
    win.removeEventListener('scroll', layout, true)
    const hadFocus = a.root.contains(doc.activeElement)
    a.view.classList.remove('rv-warning-obscured')
    if (a.tabIndex === null) a.view.removeAttribute('tabindex')
    else a.view.setAttribute('tabindex', a.tabIndex)
    if (!a.wasInert) a.view.removeAttribute('inert')
    if (hadFocus && a.view.isConnected && a.prior?.isConnected)
      try {
        a.prior.focus({ preventScroll: true })
      } catch {}
    // A settled warning may animate visually; it has no authority, cannot receive focus
    // or pointer input, and is discarded immediately on replacement/unload.
    if (
      animate &&
      a.view.isConnected &&
      typeof win.setTimeout === 'function' &&
      !win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ) {
      discardRetiring()
      a.root.setAttribute('inert', '')
      a.root.setAttribute('aria-hidden', 'true')
      a.root.style.pointerEvents = 'none'
      a.root.classList.add('rv-retiring')
      const r = { root: a.root, style: a.style, timer: null }
      retiring = r
      r.timer = win.setTimeout(() => {
        if (retiring === r) discardRetiring()
      }, 200)
    } else {
      a.root.remove()
      a.style.remove()
    }
  }
  function layout() {
    if (!active) return
    const { view, root } = active
    if (!view.isConnected) {
      clear()
      return
    }
    const r = view.getBoundingClientRect(),
      left = Math.max(0, r.left),
      top = Math.max(0, r.top),
      width = Math.max(0, Math.min(win.innerWidth, r.right) - left),
      height = Math.max(0, Math.min(win.innerHeight, r.bottom) - top)
    Object.assign(root.style, {
      left: left + 'px',
      top: top + 'px',
      width: width + 'px',
      height: height + 'px',
      visibility: width && height ? 'visible' : 'hidden',
    })
    root.classList.toggle('rv-compact', width < 460)
  }
  function sync(view, epoch, first, choose) {
    if (!view || !epoch) {
      clear()
      return
    }
    if (!first) {
      if (active) clear(active.view === view && active.epoch === epoch)
      return
    }
    const [id, prompt] = first
    if (active?.view === view && active.epoch === epoch && active.id === id) {
      layout()
      return
    }
    clear()
    if (!view.isConnected || !doc.body) return
    const model = prompt?.model
    const root = node('div', 'rv-warning-overlay'),
      style = node('style', null, CSS),
      dialog = node('section', 'rv-dialog')
    dialog.setAttribute('role', 'alertdialog')
    dialog.setAttribute('aria-labelledby', 'rv-warning-title')
    dialog.setAttribute('aria-describedby', 'rv-warning-body')
    const icon = node('div', 'rv-icon', '\u26a0')
    icon.setAttribute('aria-hidden', 'true')
    dialog.append(icon)
    const title = node(
      'h2',
      null,
      typeof model?.title === 'string' ? model.title : t('Review your selection')
    )
    title.id = 'rv-warning-title'
    dialog.append(title)
    const content = node('div')
    content.id = 'rv-warning-body'
    dialog.append(content)
    if (Array.isArray(model?.rows) && model.rows.length > 0) {
      const count = model.rows.length
      content.append(
        node(
          'p',
          'rv-lede',
          t(
            count === 1
              ? '{count} ship in Fleet {fleet} needs supplies.'
              : '{count} ships in Fleet {fleet} need supplies.',
            { count, fleet: model.fleet }
          )
        )
      )
      const table = node('table', 'rv-supplies'),
        head = node('thead'),
        body = node('tbody'),
        headers = node('tr')
      for (const label of [t('Ship'), t('Fuel'), t('Ammunition')]) {
        const cell = node('th', null, label)
        cell.setAttribute('scope', 'col')
        headers.append(cell)
      }
      head.append(headers)
      table.append(head, body)
      for (const row of model.rows) {
        const item = node('tr'),
          name = node('th', null, row.name)
        name.setAttribute('scope', 'row')
        item.append(name)
        for (const value of [row.fuel, row.ammo]) {
          item.append(
            value
              ? node(
                  'td',
                  value.current < value.full ? 'rv-short' : null,
                  value.current + ' / ' + value.full
                )
              : node('td', null, '—')
          )
        }
        body.append(item)
      }
      content.append(table, node('p', 'rv-risk', model.messages[0]))
      if (model.uncertainty)
        content.append(node('p', 'rv-risk', t('RV couldn’t verify supplies for some ships.')))
      // Keep the supply concern first, then every independent expedition concern.
      if (model.messages.length > 1) {
        const evidence = node('div', 'rv-evidence')
        for (const message of model.messages.slice(1)) evidence.append(node('p', null, message))
        content.append(evidence)
      }
    } else {
      const evidence = node('div', 'rv-evidence')
      if (model?.selection) {
        content.setAttribute('tabindex', '0')
        const { recipient, ships } = model.selection,
          group = node('div', 'rv-selection')
        if (recipient)
          group.append(node('strong', null, t('Ship to modernize')), node('div', null, recipient))
        group.append(
          node(
            'strong',
            null,
            t('{heading} ({count})', {
              heading: recipient ? t('Ships used for modernization') : t('Ships to dismantle'),
              count: ships.length,
            })
          )
        )
        for (const ship of ships) group.append(node('div', 'rv-selected-ship', ship))
        if (model.selection.gearTitle) {
          group.append(node('strong', 'rv-disposition', model.selection.gearTitle))
          for (const row of model.selection.loadouts ?? []) group.append(node('div', null, row))
        }
        evidence.append(group)
      }
      const lines =
        Array.isArray(model?.messages) && model.messages.length
          ? model.messages
          : [t('Warning details are unavailable. Check your selection before continuing.')]
      for (const part of lines)
        if (typeof part === 'string' && part) evidence.append(node('p', null, part))
      content.append(evidence)
    }
    const actions = node('div', 'rv-actions'),
      proceed = node('button', 'rv-proceed', t('Proceed Anyway')),
      cancel = node('button', 'rv-cancel', t('Cancel'))
    proceed.type = cancel.type = 'button'
    actions.append(proceed, cancel)
    const reload = node(
      'p',
      'rv-reload',
      t('If an error appears after you cancel or the timer runs out, reload the game.')
    )
    const clock = node('div', 'rv-time')
    dialog.append(actions, reload, clock)
    root.append(dialog)
    const a = {
      root,
      style,
      view,
      epoch,
      id,
      prior: doc.activeElement,
      resize: null,
      interval: null,
      decided: false,
      tabIndex: view.getAttribute('tabindex'),
      wasInert: view.hasAttribute('inert'),
    }
    const now = () => win.performance.timeOrigin + win.performance.now()
    let deadline = null
    // Keep the clock in the same language as the open warning, without resetting the deadline.
    const countdown = t('Cancels in {seconds}s')
    function tick() {
      if (active !== a) return
      if (deadline === null) {
        clock.textContent = t('This request will be canceled automatically.')
        return
      }
      const seconds = Math.max(0, Math.min(30, Math.ceil((deadline - now()) / 1000)))
      clock.textContent = countdown.replace('{seconds}', String(seconds).padStart(2, '0'))
      clock.classList.toggle('rv-urgent', seconds <= 5)
      if (seconds === 0) proceed.disabled = true
    }
    function decision(allow) {
      if (active !== a || a.decided || (allow && deadline !== null && now() >= deadline)) return
      a.decided = true
      proceed.disabled = cancel.disabled = true
      choose(epoch, id, allow)
    }
    proceed.addEventListener('click', () => decision(true))
    cancel.addEventListener('click', () => decision(false))
    dialog.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        ev.stopPropagation()
        decision(false)
      }
      if (ev.key === 'Tab') {
        const controls = [
          ...dialog.querySelectorAll('button:not(:disabled),summary,[tabindex="0"]'),
        ]
        if (
          controls.length &&
          ((ev.shiftKey && doc.activeElement === controls[0]) ||
            (!ev.shiftKey && doc.activeElement === controls.at(-1)))
        ) {
          ev.preventDefault()
          controls[ev.shiftKey ? controls.length - 1 : 0].focus()
        }
      }
    })
    active = a
    try {
      doc.body.append(style, root)
      view.classList.add('rv-warning-obscured')
      view.setAttribute('tabindex', '-1')
      view.setAttribute('inert', '')
      win.addEventListener('resize', layout)
      win.addEventListener('scroll', layout, true)
      if (typeof win.ResizeObserver === 'function') {
        a.resize = new win.ResizeObserver(layout)
        a.resize.observe(view)
      }
      layout()
      if (!root.isConnected || root.style.visibility !== 'visible' || doc.hidden)
        throw Error('Warning unavailable')
      deadline = now() + 30000
      tick()
      a.interval = win.setInterval(tick, 100)
      cancel.focus({ preventScroll: true })
      return deadline
    } catch (err) {
      clear()
      throw err
    }
  }
  return Object.freeze({ sync, clear, layout })
}
module.exports = Object.freeze({ createOverlay, CSS })
