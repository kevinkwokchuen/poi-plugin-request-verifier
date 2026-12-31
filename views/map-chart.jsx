'use strict'
const React = require('react')
const { t } = require('../locale.cjs')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const types = require('../data/leveling-node-types.json')
const layoutLabels = require('./map-label-layout.cjs')
const iconTypes = {
  Start: 'start',
  Surface: 'battle',
  'Pure ASW': 'battle',
  'Boss submarine': 'boss',
  'Boss surface': 'boss',
  'Boss mixed/variable': 'boss',
  'Boss enemy combined': 'boss',
  Whirlpool: 'whirlpool',
  'Noncombat/empty': 'noncombat',
  Resource: 'resource',
  Harbor: 'harbor',
  'Player route choice': 'unvisited',
  'Air raid': 'airraid',
  'Night-only': 'night',
  'Mixed surface/ASW': 'battle',
  'Dual-air battle': 'airbattle',
}
const asset = (name) => pathToFileURL(join(__dirname, '../assets/leveling', name)).href
const submarine = asset('icons/asw-generic.svg')
module.exports = function MapChart({ map, graph, node, choices, formations, chooseNode }) {
  const ref = React.useRef(null)
  const layout = React.useCallback(() => {
    if (ref.current) layoutLabels(ref.current, graph)
  }, [graph])
  React.useLayoutEffect(() => {
    layout()
    const observer = new ResizeObserver(layout)
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [layout, node, choices])
  function edge(pair, i) {
    const [x, y] = graph.points[pair[0]],
      [u, v] = graph.points[pair[1]]
    return (
      <g key={i}>
        <line
          x1={x}
          y1={y}
          x2={u}
          y2={v}
          stroke="#e8effc"
          strokeWidth={4}
          strokeDasharray="11 9"
          opacity={0.88}
        />
        <path
          d="M -8 -6 L 6 0 L -8 6 Z"
          fill="#e8effc"
          opacity={0.95}
          transform={
            'translate(' +
            (x + u) / 2 +
            ' ' +
            (y + v) / 2 +
            ') rotate(' +
            (Math.atan2(v - y, u - x) * 180) / Math.PI +
            ')'
          }
        />
      </g>
    )
  }
  function point([name, [x, y]]) {
    const type = types[map][name],
      kind = iconTypes[type],
      origin = kind === 'start',
      selectable = graph.battles.includes(name),
      selected = node === name,
      assigned = selectable && choices[name].length > 0,
      style = { left: ((x - 62) / 1085) * 100 + '%', top: ((y - 55) / 593) * 100 + '%' }
    const content = (
      <>
        <img
          className="mock-node-art"
          aria-hidden="true"
          alt=""
          src={asset('icons/' + kind + '.png')}
          onLoad={layout}
        />
        {(type === 'Pure ASW' || type === 'Boss submarine') && (
          <img className="mock-asw" aria-hidden="true" alt="" src={submarine} onLoad={layout} />
        )}{' '}
        {!origin && (
          <b className="mock-node-label" aria-hidden="true">
            {(selected ? '▸ ' : '') + name + (assigned ? ' ✓' : '')}
          </b>
        )}
      </>
    )
    const common = { key: name, style, 'data-node': name, 'data-icon': kind }
    if (!selectable)
      return (
        <span {...common} className={origin ? 'rv-origin' : 'rv-transit'} title={name}>
          {content}
        </span>
      )
    const label = t('{map} {node} · {formations}', {
      map,
      node: name,
      formations: choices[name].map((id) => formations[id]).join(' / ') || formations[0],
    })
    return (
      <button
        {...common}
        type="button"
        className={'rv-node' + (assigned ? ' assigned' : '')}
        title={label}
        aria-label={label}
        aria-pressed={selected}
        onClick={() => chooseNode(name)}
      >
        {content}
      </button>
    )
  }
  return (
    <div
      ref={ref}
      className="rv-chart rv-native-chart"
      role="group"
      aria-label={t('{map} route map', { map })}
    >
      <img className="rv-terrain" src={asset(map + '.png')} alt="" onLoad={layout} />
      <svg className="rv-label-leaders" aria-hidden="true" />
      <svg viewBox="62 55 1085 593" aria-hidden="true">
        {graph.routes.map((pair, id) => pair && edge(pair, id))}
      </svg>
      {Object.entries(graph.points).map(point)}
    </div>
  )
}
module.exports.submarine = submarine
