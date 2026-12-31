const React = require('react')
const { t } = require('../locale.cjs')
const { maps } = require('../rules/leveling.cjs')
const MapChart = require('./map-chart.cjs')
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
  const leveling = tab === 'leveling' && (
    <section className="general">
      {group(
        t('Formations'),
        <div key="rv-formation" className="rv-formation">
          <div className="rv-map-controls">
            <label>
              {t('Map')}
              <select
                aria-label={t('Sortie map')}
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
          <MapChart
            map={map}
            graph={graph}
            node={node}
            choices={choices}
            formations={formations}
            chooseNode={chooseNode}
          />
          <div className="rv-native-legend">
            <span>
              <b>▸ D</b> {t('Selected')}
            </span>
            <span>
              <b>F ✓</b> {t('Selected formations')}
            </span>
            <span className="rv-asw-key">
              <img src={MapChart.submarine} alt="" width="32" height="16" />{' '}
              {t('ASW / submarine boss')}
            </span>
          </div>
          <p>
            {t(
              'The map shows all documented routes; availability depends on phase and routing conditions.'
            )}
          </p>
          <p>
            {t(
              'Choose one or more formations. If none of your choices are available in battle, you can choose freely. Select Unrestricted to clear your selection.'
            )}
          </p>
        </div>
      )}
      {group(
        t('Retreat only'),
        retreat('retreat52', t('5-2 C · Retreat only'), 'C'),
        retreat('retreat75', t('7-5 A · Retreat only'), 'A')
      )}
    </section>
  )

  return { leveling, levelOption }
}
