'use strict'
// Serialized by the independent masking controller. Read the displayed scene only.
// No Pixi callbacks, synthetic events, game writes, or guessed screen targets.
module.exports = function installMask(win, ruleSource, current) {
  let rule
  const doc = win.document
  if (!doc?.body || !win.setTimeout) return
  const types = [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'click',
    'touchstart',
    'touchend',
  ]
  const animation =
    typeof win.requestAnimationFrame === 'function' &&
    typeof win.cancelAnimationFrame === 'function'
  let timer,
    marks = [],
    last = '',
    closed = false
  function clear() {
    for (const mark of marks) mark.remove()
    marks = []
    last = ''
  }
  function close() {
    if (closed) return
    closed = true
    if (animation) win.cancelAnimationFrame(timer)
    else win.clearTimeout(timer)
    for (const type of types) win.removeEventListener(type, guard, true)
    clear()
  }
  function renderer() {
    const pixi = win.PIXI,
      found = new Set()
    for (const ticker of [pixi?.ticker?.shared, pixi?.Ticker?.system, pixi?.Ticker?.shared]) {
      let link = ticker?._head?.next
      for (let i = 0; link && i < 256; i++, link = link.next) {
        const r = link.context?.renderer
        if (
          r?.view?.tagName === 'CANVAS' &&
          r.view.isConnected &&
          r.view.ownerDocument === doc &&
          r._lastObjectRendered &&
          r.screen
        )
          found.add(r)
      }
    }
    if (found.size === 1) return found.values().next().value
  }
  const visible = (o) =>
    o && o.visible === true && o.renderable !== false && o.worldAlpha > 0 && !o._destroyed
  // Recognize real, visible controls before they become interactive. Do not infer geometry.
  const active = (o) => visible(o)
  function controls(stage) {
    let result
    const pending = [stage]
    for (let n = 0; pending.length; n++) {
      if (n > 5000) return
      const group = pending.pop()
      if (!visible(group)) continue
      if (rule.retreat && group._btn_march && group._btn_retreat) {
        const a = group._btn_march,
          b = group._btn_retreat
        if (
          result ||
          a === b ||
          a.parent !== group ||
          b.parent !== group ||
          !active(a) ||
          !active(b)
        )
          return
        result = { blocked: [a], allowed: [b] }
      } else if (
        !rule.retreat &&
        Array.isArray(group._boxes) &&
        [5, 6].includes(group._boxes.length) &&
        group._boxes.some((x) => x?._points && x?._btn)
      ) {
        if (result) return
        const offered = []
        for (const [i, box] of group._boxes.entries()) {
          if (box?.parent !== group || !box._points || box._btn?.parent !== box) return
          if (box._enabled === false && box.visible === false) continue
          if (
            !visible(box) ||
            box._enabled !== true ||
            !active(box._btn) ||
            box._btn._type !== i + 1
          )
            return
          offered.push(box._btn)
        }
        // This is only a pre-click guard. No submitted request is evaluated here.
        const allowed = offered.filter((b) => rule.allowed.includes(b._type))
        if (!allowed.length || allowed.length === offered.length) return
        result = { blocked: offered.filter((b) => !allowed.includes(b)), allowed }
      }
      if (group.interactiveChildren !== false && Array.isArray(group.children)) {
        if (pending.length + group.children.length > 5000) return
        for (const child of group.children) pending.push(child)
      }
    }
    return result
  }
  function polygon(button, rect, screen) {
    const { a, b, c, d, tx, ty } = button.worldTransform
    let points
    if (rule.retreat) {
      points = button.hitArea?.points
      if (!Array.isArray(points) || points.length < 6 || points.length % 2) return
    } else {
      if (button.hitArea) return
      const { width: w, height: h } = button.texture.orig
      const x = -button.anchor.x * w,
        y = -button.anchor.y * h
      points = [x, y, x + w, y, x + w, y + h, x, y + h]
    }
    const xy = []
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i],
        y = points[i + 1]
      const u = (a * x + c * y + tx - screen.x) / screen.width,
        v = (b * x + d * y + ty - screen.y) / screen.height
      if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return
      xy.push([rect.left + u * rect.width, rect.top + v * rect.height])
    }
    const xs = xy.map((p) => p[0]),
      ys = xy.map((p) => p[1])
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys)
    if (
      !(
        right - left > 1 &&
        bottom - top > 1 &&
        right - left < rect.width / 2 &&
        bottom - top < rect.height / 2
      )
    )
      return
    return { xy, left, right, top, bottom }
  }
  function inspect() {
    if (!current()) {
      close()
      return
    }
    rule = typeof ruleSource === 'function' ? ruleSource() : ruleSource
    if (!rule) return
    const r = renderer()
    if (!r) return
    const buttons = controls(r._lastObjectRendered)
    if (!buttons) return
    const rect = r.view.getBoundingClientRect()
    const project = (btn) => polygon(btn, rect, r.screen)
    const shapes = buttons.blocked.map(project),
      allowed = buttons.allowed.map(project)
    if (shapes.some((p) => !p) || allowed.some((p) => !p)) return
    if (rule.retreat) {
      const keep = allowed[0]
      // Cover the full button tile including the corners outside Pixi's polygon.
      // Derive its size from both live controls. Keep a gap before Retreat.
      const p = shapes[0],
        cx = (p.left + p.right) / 2,
        cy = (p.top + p.bottom) / 2
      const other = (keep.left + keep.right) / 2,
        span = Math.abs(other - cx)
      if (span < 1 || Math.abs((keep.top + keep.bottom) / 2 - cy) > span / 2) return
      const rx = Math.max((p.right - p.left) * 0.68, span * 0.47),
        ry = Math.max((p.bottom - p.top) * 0.8, span * 0.42)
      const left = Math.max(rect.left, cx - rx, other < cx ? keep.right + 1 : -Infinity)
      const right = Math.min(rect.left + rect.width, cx + rx, other > cx ? keep.left - 1 : Infinity)
      const top = Math.max(rect.top, cy - ry),
        bottom = Math.min(rect.top + rect.height, cy + ry)
      if (left > p.left || right < p.right || top > p.top || bottom < p.bottom) return
      shapes[0] = {
        left,
        right,
        top,
        bottom,
        xy: [
          [left, top],
          [right, top],
          [right, bottom],
          [left, bottom],
        ],
      }
    }
    if (
      allowed.some((keep) =>
        shapes.some(
          (p) =>
            p.left < keep.right && p.right > keep.left && p.top < keep.bottom && p.bottom > keep.top
        )
      )
    )
      return
    return { canvas: r.view, shapes }
  }
  function contains(points, x, y) {
    let hit = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [a, b] = points[i],
        [c, d] = points[j]
      if (
        (x - a) * (d - b) === (y - b) * (c - a) &&
        x >= Math.min(a, c) &&
        x <= Math.max(a, c) &&
        y >= Math.min(b, d) &&
        y <= Math.max(b, d)
      )
        return true
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit
    }
    return hit
  }
  function guard(e) {
    // Re-read at input time even between paints or after layout changes.
    try {
      // A real DOM hit shield keeps pointer-down off the game canvas. Also
      // intercept canvas events in the frame before first paint or after resize.
      const wasShield = marks.includes(e.target)
      const target = inspect()
      draw(target)
      // A stale DOM target must never bypass liveness, rule or geometry checks.
      // Retiring the target does not replay the user's click on the canvas.
      if (!target || (!wasShield && e.target !== target.canvas)) return
      for (const p of e.changedTouches || [e]) {
        if (target.shapes.some((s) => contains(s.xy, p.clientX, p.clientY))) {
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
      }
    } catch {
      clear()
    }
  }
  function draw(target) {
    if (!target) return clear()
    const key = JSON.stringify([rule, target.shapes])
    if (last === key) return
    clear()
    for (const { xy, left, right, top, bottom } of target.shapes) {
      const mark = doc.createElement('div')
      mark.textContent = rule.retreat ? rule.retreatText || 'Retreat only' : '×'
      const clip = xy.map(([x, y]) => x - left + 'px ' + (y - top) + 'px').join(',')
      Object.assign(mark.style, {
        position: 'fixed',
        pointerEvents: 'auto',
        touchAction: 'none',
        userSelect: 'none',
        cursor: 'not-allowed',
        zIndex: '2147483646',
        left: left + 'px',
        top: top + 'px',
        width: right - left + 'px',
        height: bottom - top + 'px',
        clipPath: rule.retreat ? 'none' : 'polygon(' + clip + ')',
        background: 'rgba(18,27,38,.83)',
        color: '#fff',
        display: 'grid',
        placeItems: 'center',
        font: 'bold ' + Math.min(18, (right - left) / 8) + 'px sans-serif',
      })
      doc.body.appendChild(mark)
      marks.push(mark)
    }
    last = key
  }
  function refresh() {
    if (closed) return
    try {
      draw(inspect())
    } catch {
      clear()
    }
  }
  function paint() {
    refresh()
    if (!closed) timer = animation ? win.requestAnimationFrame(paint) : win.setTimeout(paint, 40)
  }
  for (const type of types) win.addEventListener(type, guard, { capture: true, passive: false })
  close.refresh = refresh
  paint()
  return close
}
