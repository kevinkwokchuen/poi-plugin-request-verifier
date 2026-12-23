const React = require('react')
const { t } = require('../locale.cjs')
const { maps } = require('../rules/leveling.cjs')
module.exports = function levelingSection({
  draft,
  option,
  update,
  location,
  setLocation,
  locked,
  tab,
  group,
}) {
  const levels = draft.leveling
  const levelOption = (key, title, description) =>
    option(title, description, levels[key], (checked) =>
      update((p) => ({ ...p, leveling: { ...p.leveling, [key]: checked } }))
    )
  const retreat = (key, title, node) =>
    levelOption(
      key,
      title,
      t(
        'You can’t advance after the battle at {node}, even at full HP. Select Retreat to return to port.',
        { node }
      )
    )
  const formations = [
    t('Unrestricted'),
    t('Line Ahead'),
    t('Double Line'),
    t('Diamond'),
    t('Echelon'),
    t('Line Abreast'),
    t('Vanguard'),
  ]
  const { map, node } = location,
    graph = maps[map],
    choices = levels.formations[map]
  const chooseNode = (name) => setLocation({ map, node: name })
  function toggleFormation(id) {
    return update((p) => {
      const f = p.leveling.formations,
        ids = f[map][node]
      const next =
        id === 0
          ? []
          : ids.includes(id)
          ? ids.filter((v) => v !== id)
          : [...ids, id].sort((a, b) => a - b)
      return {
        ...p,
        leveling: { ...p.leveling, formations: { ...f, [map]: { ...f[map], [node]: next } } },
      }
    })
  }
  function formationButton(name, id) {
    const selected = id === 0 ? !choices[node].length : choices[node].includes(id)
    return (
      <button
        key={id}
        type="button"
        className="rv-choice"
        disabled={locked}
        aria-pressed={selected}
        onClick={() => toggleFormation(id)}
      >
        {name}
      </button>
    )
  }
  function edge(pair) {
    const [x, y] = graph.points[pair[0]],
      [u, v] = graph.points[pair[1]]
    return (
      <g key={pair}>
        <line x1={x} y1={y} x2={u} y2={v} stroke={'#617d92'} strokeWidth={2} />
        <path
          d="M -5 -4 L 3 0 L -5 4 Z"
          fill={'#aec2d2'}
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
    const style = { left: x / 6 + '%', top: y / 3 + '%' }
    if (name === 'X')
      return (
        <span key={name} style={style} className="rv-origin">
          {t('Start')}
        </span>
      )
    if (!graph.battles.includes(name))
      return (
        <span key={name} style={style} className="rv-transit">
          {name}
        </span>
      )
    const label = t('{map} {node} · {formations}', {
      map,
      node: name,
      formations: choices[name].map((id) => formations[id]).join(' / ') || formations[0],
    })
    return (
      <button
        key={name}
        style={style}
        type="button"
        className={'rv-node' + (choices[name].length ? ' assigned' : '')}
        aria-label={label}
        title={label}
        aria-pressed={node === name}
        onClick={() => chooseNode(name)}
      >
        {name}
      </button>
    )
  }
  const leveling = tab === 'leveling' && (
    <section className="general">
      {group(
        t('Retreat only'),
        retreat('retreat52', t('5-2 C · Retreat only'), 'C'),
        retreat('retreat75', t('7-5 A · Retreat only'), 'A')
      )}
      {group(
        t('Formations'),
        <div key="rv-formation" className="rv-formation">
          <div className="rv-map-controls">
            <label>
              {t('Map')}
              <select
                aria-label={t('Leveling map')}
                value={map}
                onChange={(x) => {
                  const map = x.target.value
                  setLocation({ map, node: maps[map].first })
                }}
              >
                {Object.keys(maps)
                  .sort()
                  .map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {t('Node')}
              <select
                aria-label={t('Battle node on {map}', { map })}
                value={node}
                onChange={(x) => chooseNode(x.target.value)}
              >
                {[...graph.battles].map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div
            className="rv-choices"
            role="group"
            aria-label={t('Formations at {map} {node}', { map, node })}
          >
            {formations.map(formationButton)}
          </div>
          <div className="rv-chart" role="group" aria-label={t('{map} route map', { map })}>
            <svg viewBox="0 0 600 300" aria-hidden={true}>
              {graph.routes.slice(1).map(edge)}
            </svg>
            {Object.entries(graph.points).map(point)}
          </div>
          <div className="rv-legend">
            <span>{t('Selected')}</span>
            <span>{t('Selected formations')}</span>
            <span>{t('Unrestricted')}</span>
          </div>
          <p>
            {t(
              'Choose one or more formations. If none of your choices are available in battle, you can choose freely. Select Unrestricted to clear your selection.'
            )}
          </p>
        </div>
      )}
    </section>
  )

  return { leveling, levelOption }
}
