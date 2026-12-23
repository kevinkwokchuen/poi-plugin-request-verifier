const React = require('react')
const { t } = require('../locale.cjs')
const C = require('./selector-catalog.cjs'),
  L = require('./localized-hints.cjs')
module.exports = function farmingRow({
  draft,
  expanded,
  setExpanded,
  update,
  number,
  settingBox,
  sourceTip,
  shipBanner,
  locked,
  Thumbnail,
}) {
  function sourceTitle(c) {
    return c.forms
      .map((f) => {
        const form = f.name ?? t('Unknown form')
        return f.owned === null ? form : t('{form} ×{count}', { form, count: f.owned })
      })
      .join(' / ')
  }
  function row(r) {
    const op = C.activeFloor(draft.remodelOpportunitySelection, r.id),
      key = 'reward:' + r.id,
      open = expanded === key,
      unnamed = r.carrierCount - r.carriers.length
    const choices = op?.sources ?? r.sourceIds,
      known = new Set(r.carriers.map((x) => x.id)),
      unresolvedSelected = choices.filter((id) => !known.has(id)).length
    const changeSources = (sources) =>
      update((p) => ({
        ...p,
        remodelOpportunitySelection: p.remodelOpportunitySelection.map((x) =>
          x.equipment === r.id
            ? sources === undefined
              ? { equipment: x.equipment, minCarriers: x.minCarriers }
              : { ...x, sources }
            : x
        ),
      }))
    const ownedCount = op?.sources ? C.carrierTotal(r, op.sources) : r.ownedCarriers
    const ownedText =
      ownedCount === null
        ? t('Ship count unavailable')
        : t(ownedCount === 1 ? '{count} eligible ship' : '{count} eligible ships', {
            count: ownedCount,
          }) + (op?.sources ? ' ' + t('(selected targets only)') : '')
    return (
      <div
        key={key}
        className={'family remodel-card' + (open ? ' open' : '') + (op ? ' protected' : '')}
      >
        <button
          type="button"
          className="family-head"
          aria-expanded={open}
          onClick={() => setExpanded(open ? null : key)}
        >
          <Thumbnail row={r} />
          <span className="family-namebox">
            <strong className="ship-name">{L.equipment(r.name)}</strong>
            <span className="family-names">
              {t(r.carrierCount === 1 ? '{count} remodel target' : '{count} remodel targets', {
                count: r.carrierCount,
              })}
            </span>
          </span>
          {op && (
            <span className="status">
              {t(op.minCarriers === 1 ? 'Keep at least {min} ship' : 'Keep at least {min} ships', {
                min: op.minCarriers,
              })}
            </span>
          )}
          <span className="owned">{ownedText}</span>
          <span className="chevron" />
        </button>
        {open && (
          <div className="family-body remodel-body">
            <div className="remodel-floor">
              {number(t('Keep at least'), op?.minCarriers ?? 0, (v) =>
                update((p) => ({
                  ...p,
                  remodelOpportunitySelection: C.carrierFloor(
                    p.remodelOpportunitySelection,
                    r.id,
                    v
                  ),
                }))
              )}
              <small>
                {t('Each ship counts once, even if it can reach several selected targets.')}
              </small>
            </div>
            <div className="remodel-source-head">
              <strong>{t('Remodel targets')}</strong>
              {op &&
                settingBox(t('All targets'), op.sources === undefined, (v) =>
                  changeSources(v ? undefined : [...r.sourceIds])
                )}
            </div>
            <div className="remodel-sources">
              {r.carriers.map((c) => (
                <label
                  key={c.id}
                  className="remodel-source"
                  {...sourceTip(r, c.name, sourceTitle(c))}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(op && choices.includes(c.id))}
                    disabled={locked || !op || (choices.length === 1 && choices.includes(c.id))}
                    onChange={(x) => changeSources(C.toggle(choices, c.id, x.target.checked))}
                  />
                  {shipBanner(c.targetId)}
                  <strong>{c.name}</strong>
                  <small>
                    {c.owned === null
                      ? t('Ship count unavailable')
                      : t('{count} eligible', { count: c.owned })}
                  </small>
                </label>
              ))}
            </div>
            {unnamed > 0 && (
              <p className="count">
                {t('Remodel targets without names · {count}', { count: unnamed }) +
                  (op && unresolvedSelected
                    ? ' · ' + t('Still selected · {count}', { count: unresolvedSelected })
                    : '')}
              </p>
            )}
            <small className="remodel-note">
              {t('Set the minimum to 0 to turn off this warning.')}
            </small>
          </div>
        )}
      </div>
    )
  }

  return row
}
