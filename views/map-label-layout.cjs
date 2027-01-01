'use strict'
function layoutLabels(chart, graph) {
  const box = chart.getBoundingClientRect()
  if (!box.width) return
  const local = (r) => ({ x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height })
  const expand = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d })
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  const area = (a, b) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  const point = ([x, y]) => [((x - 62) / 1085) * box.width, ((y - 55) / 593) * box.height]
  function lineHits(rect, [x1, y1, x2, y2]) {
    let lo = 0,
      hi = 1
    const dx = x2 - x1,
      dy = y2 - y1
    for (const [p, q] of [
      [-dx, x1 - rect.x],
      [dx, rect.x + rect.w - x1],
      [-dy, y1 - rect.y],
      [dy, rect.y + rect.h - y1],
    ]) {
      if (Math.abs(p) < 1e-9) {
        if (q < 0) return false
        continue
      }
      const k = q / p
      if (p < 0) lo = Math.max(lo, k)
      else hi = Math.min(hi, k)
      if (lo > hi) return false
    }
    return true
  }
  const lines = graph.routes
    .filter((e) => e && e.length === 2)
    .map((e) => [...point(graph.points[e[0]]), ...point(graph.points[e[1]])])
  const artwork = Array.from(chart.querySelectorAll('.mock-node-art'), (el) => ({
    el,
    rect: local(el.getBoundingClientRect()),
  }))
  const badges = [...chart.querySelectorAll('.mock-asw')]
  for (const badge of badges) {
    badge.style.removeProperty('left')
    badge.style.removeProperty('top')
    const r = local(badge.getBoundingClientRect())
    const parent = local(badge.parentElement.getBoundingClientRect())
    const own = badge.parentElement.querySelector('.mock-node-art')
    const others = artwork.filter((a) => a.el !== own).map((a) => a.rect)
    const cost = (p) =>
      others.reduce((n, a) => n + area(p, a), 0) +
      Math.max(0, -p.x, -p.y, p.x + p.w - box.width, p.y + p.h - box.height) * 100
    if (cost(r) > 0) {
      const alternatives = [
        { ...r, x: parent.x - r.w - 2 },
        { ...r, x: parent.x + (parent.w - r.w) / 2, y: parent.y - r.h - 2 },
        { ...r, x: parent.x + (parent.w - r.w) / 2, y: parent.y + parent.h + 2 },
      ]
      alternatives.sort((a, b) => cost(a) - cost(b))
      if (cost(alternatives[0]) < cost(r)) {
        badge.style.left = alternatives[0].x - parent.x + 'px'
        badge.style.top = alternatives[0].y - parent.y + r.h / 2 + 'px'
      }
    }
  }
  const icons = [...chart.querySelectorAll('.mock-node-art,.mock-asw')].map((el) =>
    expand(local(el.getBoundingClientRect()), 1.5)
  )
  const arrowheads = [...chart.querySelectorAll('svg g path')].map((el) =>
    expand(local(el.getBoundingClientRect()), 1)
  )
  const anchors = Object.entries(graph.points).map(([n, p]) => ({ n, xy: point(p) }))
  const routePadding = (2.5 * box.width) / 1085 + 1
  const items = [...chart.querySelectorAll('.mock-node-label')].map((label) => {
    const el = label.parentElement,
      r = local(el.getBoundingClientRect()),
      im = local(el.querySelector('.mock-node-art').getBoundingClientRect()),
      lr = label.getBoundingClientRect()
    return {
      label,
      el,
      n: el.dataset.node,
      x: r.x + r.w / 2,
      y: r.y + r.h / 2,
      iw: im.w,
      ih: im.h,
      w: lr.width,
      h: lr.height,
    }
  })
  const angles = [
    90, 0, 180, 270, 45, 135, 315, 225, 67.5, 112.5, 22.5, 157.5, 202.5, 337.5, 247.5, 292.5, 15,
    30, 60, 75, 105, 120, 150, 165, 195, 210, 240, 255, 285, 300, 330, 345,
  ]
  const maxExtra =
    box.width < 520
      ? Math.max(45, Math.min(60, box.width * 0.15))
      : Math.max(20, Math.min(55, box.width * 0.064))
  for (const it of items) {
    let choices = []
    for (let ai = 0; ai < angles.length; ai++) {
      const a = (angles[ai] * Math.PI) / 180,
        dx = Math.cos(a),
        dy = Math.sin(a)
      const bd = Math.min(
        (it.iw / 2 + it.w / 2 + 3) / Math.max(Math.abs(dx), 1e-9),
        (it.ih / 2 + it.h / 2 + 3) / Math.max(Math.abs(dy), 1e-9)
      )
      for (let extra = 0; extra <= maxExtra; extra += 3) {
        const d = bd + extra,
          x = it.x + dx * d,
          y = it.y + dy * d,
          r = { x: x - it.w / 2, y: y - it.h / 2, w: it.w, h: it.h }
        if (r.x < 2 || r.y < 2 || r.x + r.w > box.width - 2 || r.y + r.h > box.height - 2) continue
        const rr = expand(r, routePadding),
          iconHits = icons.filter((i) => overlap(r, i)).length,
          routeHits = lines.filter((l) => lineHits(rr, l)).length,
          arrowHits = arrowheads.filter((i) => overlap(r, i)).length
        let score = d + ai * 0.55 + extra * 0.45
        const neighbor = anchors
          .filter((o) => o.n !== it.n)
          .reduce((m, o) => Math.min(m, Math.hypot(x - o.xy[0], y - o.xy[1])), Infinity)
        // Prefer a local label, including proximity to unlabeled start markers.
        // If no local collision-free position exists, show a solid association leader.
        const detached = neighbor < d + 0.25 || extra >= 15
        if (neighbor < d + 0.25) score += 120 + (d - neighbor) * 6
        if (detached) {
          score += 20
          const segment = [it.x, it.y, x, y]
          score +=
            artwork.filter((a) => a.el.parentElement !== it.el && lineHits(a.rect, segment))
              .length * 80
        }
        const violations = iconHits * 5000 + routeHits * 300 + arrowHits * 600
        choices.push({
          r,
          x,
          y,
          score,
          violations,
          iconHits,
          routeHits,
          arrowHits,
          dir: angles[ai],
          detached,
        })
      }
    }
    choices.sort((a, b) => a.violations - b.violations || a.score - b.score)
    it.choices = choices
  }
  // Constrained labels first; recursively place zero-intersection choices, then use measured least-overlap fallback if necessary.
  const order = [...items].sort(
    (a, b) =>
      a.choices.filter((c) => !c.violations).length -
        b.choices.filter((c) => !c.violations).length || b.w - a.w
  )
  const chosen = new Map()
  let budget = 120000
  function search(i) {
    if (i === order.length) return true
    if (--budget < 0) return false
    // Choose the still-unplaced label with the fewest currently viable positions.
    const placed = [...chosen.values()]
    let it, candidates
    for (const item of order) {
      if (chosen.has(item)) continue
      const available = []
      for (const c of item.choices) {
        if (c.violations) break
        if (!placed.some((p) => overlap(expand(c.r, 1), p.r))) available.push(c)
        if (candidates && available.length >= candidates.length) break
      }
      if (!available.length) return false
      if (!candidates || available.length < candidates.length) {
        it = item
        candidates = available
      }
    }
    for (const c of candidates) {
      chosen.set(it, c)
      if (search(i + 1)) return true
      chosen.delete(it)
      if (budget < 0) break
    }
    return false
  }
  const solved = search(0)
  if (!solved) {
    chosen.clear()
    for (const it of order) {
      let best = null,
        bestScore = Infinity
      for (const c of it.choices) {
        const v =
          c.score +
          c.violations +
          [...chosen.values()].reduce(
            (s, p) => s + (overlap(expand(c.r, 1), p.r) ? 5000 + area(c.r, p.r) * 30 : 0),
            0
          )
        if (v < bestScore) {
          best = c
          bestScore = v
        }
      }
      if (best) chosen.set(it, best)
    }
  }
  let routes = 0,
    arrows = 0,
    art = 0,
    labels = 0
  const placed = []
  const leaderLayer = chart.querySelector('.rv-label-leaders')
  leaderLayer?.replaceChildren()
  leaderLayer?.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height)
  // Retain the selected R2 labels/anchors. Only route their association cues.
  // A visibility graph uses clearance-expanded corners of unrelated labels,
  // icons and badges, preserving the existing solid arrowless stroke.
  const cueObstacles = [
    ...Array.from(chart.querySelectorAll('.mock-node-art,.mock-asw'), (el) => ({
      owner: el.parentElement.dataset.node,
      rect: local(el.getBoundingClientRect()),
    })),
    ...Array.from(chosen, ([it, c]) => ({ owner: it.n, rect: c.r })),
  ]
  const segment = (a, b) => [...a, ...b]
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  function crosses(a, b) {
    const [x, y, u, v] = a,
      [p, q, r, s] = b
    if (
      Math.max(x, u) < Math.min(p, r) ||
      Math.max(p, r) < Math.min(x, u) ||
      Math.max(y, v) < Math.min(q, s) ||
      Math.max(q, s) < Math.min(y, v)
    )
      return false
    const side = (x1, y1, x2, y2, x3, y3) => (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1)
    return (
      side(x, y, u, v, p, q) * side(x, y, u, v, r, s) <= 0 &&
      side(p, q, r, s, x, y) * side(p, q, r, s, u, v) <= 0
    )
  }
  function routeCue(start, end, rects, previous) {
    const direct = segment(start, end)
    const clear = (s) => !rects.some((r) => lineHits(r, s))
    const uncrossed = (s) => !previous.some((p) => crosses(s, p))
    if (clear(direct) && uncrossed(direct)) return [start, end]
    const inChart = ([x, y]) => x >= 1 && y >= 1 && x <= box.width - 1 && y <= box.height - 1
    const inside = ([x, y], r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
    const points = [start, end]
    // Offset corner points just beyond the expanded rectangle, so a tangent
    // never enters its stroke-clearance envelope due to rounding.
    for (const r of rects) {
      const x = r.x - 0.1,
        y = r.y - 0.1,
        u = r.x + r.w + 0.1,
        v = r.y + r.h + 0.1
      for (const p of [
        [x, y],
        [x, v],
        [u, y],
        [u, v],
      ])
        if (inChart(p) && !rects.some((r) => inside(p, r))) points.push(p)
    }
    // Also permit paths near the chart boundary when several rectangles touch.
    for (const p of [
      [1, 1],
      [1, box.height - 1],
      [box.width - 1, 1],
      [box.width - 1, box.height - 1],
    ])
      if (!rects.some((r) => inside(p, r))) points.push(p)
    const edges = points.map(() => [])
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const s = segment(points[i], points[j])
        if (!clear(s)) continue
        const cost = distance(points[i], points[j]) + 2
        const crossed = !uncrossed(s)
        edges[i].push({ to: j, cost, crossed })
        edges[j].push({ to: i, cost, crossed })
      }
    }
    function shortest(avoidCrossings) {
      const costs = points.map(() => Infinity),
        parents = points.map(() => -1),
        visited = new Set()
      costs[0] = 0
      for (let i = 0; i < points.length; i++) {
        let best = -1
        for (let j = 0; j < points.length; j++)
          if (!visited.has(j) && (best < 0 || costs[j] < costs[best])) best = j
        if (best < 0 || !Number.isFinite(costs[best])) break
        if (best === 1) {
          const path = []
          for (let n = best; n !== -1; n = parents[n]) path.unshift(points[n])
          return path
        }
        visited.add(best)
        for (const edge of edges[best]) {
          if (avoidCrossings && edge.crossed) continue
          const cost = costs[best] + edge.cost + (edge.crossed ? 1000 : 0)
          if (cost < costs[edge.to]) {
            costs[edge.to] = cost
            parents[edge.to] = best
          }
        }
      }
      return null
    }
    return shortest(true) ?? shortest(false)
  }
  const cues = [...chosen]
    .filter(([, c]) => c.detached)
    .map(([it, c]) => {
      const start = [it.x, it.y],
        end = [c.x, c.y]
      const rects = cueObstacles.filter((o) => o.owner !== it.n).map((o) => expand(o.rect, 1.2))
      return {
        it,
        start,
        end,
        rects,
        blocked: rects.some((r) => lineHits(r, segment(start, end))),
      }
    })
    .sort(
      (a, b) =>
        Number(a.blocked) - Number(b.blocked) || distance(a.start, a.end) - distance(b.start, b.end)
    )
  function routeAll(order) {
    const paths = new Map(),
      segments = []
    let score = 0,
      worst = null,
      ratio = 1,
      conflicts = 0
    for (const cue of order) {
      // Preserve the old straight cue as a last resort for infeasible layouts.
      const routed = routeCue(cue.start, cue.end, cue.rects, segments)
      const path = routed ?? [cue.start, cue.end]
      paths.set(cue.it, path)
      if (!routed) {
        score += 1000000
        conflicts++
      }
      let length = 0
      const current = []
      for (let i = 1; i < path.length; i++) {
        const s = segment(path[i - 1], path[i])
        length += distance(path[i - 1], path[i])
        for (const prior of segments) {
          if (crosses(s, prior)) {
            score += 10000
            conflicts++
          }
        }
        current.push(s)
      }
      segments.push(...current)
      const direct = distance(cue.start, cue.end)
      const stretch = length / Math.max(1, direct)
      score += length - direct + 50 * Math.max(0, stretch - 1.4) ** 2
      if (stretch > ratio) {
        ratio = stretch
        worst = cue
      }
    }
    return { paths, score, conflicts, ratio, worst }
  }
  let routed = routeAll(cues)
  // A short cue drawn first can turn another cue into a confusing long detour.
  // Reorder only those difficult layouts, choosing fewer conflicts and shorter
  // paths without changing a single label position.
  if (routed.conflicts || routed.ratio > 1.6) {
    const orders = [
      [...cues].reverse(),
      [...cues].sort((a, b) => Number(b.blocked) - Number(a.blocked)),
    ]
    if (routed.worst) orders.unshift([routed.worst, ...cues.filter((c) => c !== routed.worst)])
    for (const order of orders) {
      const candidate = routeAll(order)
      if (candidate.score < routed.score) routed = candidate
    }
  }
  const cuePaths = routed.paths

  let detached = 0
  for (const [it, c] of chosen) {
    it.label.style.setProperty('--label-x', c.x - it.x + 'px')
    it.label.style.setProperty('--label-y', c.y - it.y + 'px')
    it.label.dataset.placement = String(c.dir)
    it.label.dataset.association = c.detached ? 'leader' : 'local'
    if (c.detached && leaderLayer) {
      detached++
      // Solid, arrowless association cue underneath the dotted fleet routes.
      const path = cuePaths.get(it)
      for (let i = 1; i < path.length; i++) {
        const [x1, y1, x2, y2] = segment(path[i - 1], path[i])
        const line = chart.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'line')
        for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) line.setAttribute(k, v)
        line.setAttribute('data-label-owner', it.n)
        line.setAttribute('data-label-segment', String(i - 1))
        leaderLayer.appendChild(line)
      }
    }
    routes += c.routeHits
    arrows += c.arrowHits
    art += c.iconHits
    labels += placed.filter((p) => overlap(c.r, p.r)).length
    placed.push(c)
  }
  chart.dataset.labelAudit = JSON.stringify({
    nodes: items.length,
    placed: chosen.size,
    routes,
    arrows,
    art,
    labels,
    solved,
    detached,
  })
}

module.exports = layoutLabels
