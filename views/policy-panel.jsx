'use strict'
const { t } = require('../locale.cjs'),
  L = require('./localized-hints.cjs')
const farmingRow = require('./farming-row.cjs')
const controls = require('./controls.cjs')
const MaskingPanel = require('./masking-panel.cjs')
const React = require('react'),
  { store } = require('views/create-store'),
  { config } = require('views/env')
const policy = require('../settings/player-settings.cjs'),
  C = require('./selector-catalog.cjs'),
  UI = require('./ui-display.cjs')
// Use current game master data and the local display catalogue.
// The shortlist affects only the selector. Keep saved minimums and the full remodel graph intact.
const farmingEquipment = new Set([
  26, 51, 58, 121, 50, 266, 87, 68, 99, 122, 93, 238, 106, 129, 28, 315, 30, 41, 138, 21, 88, 105,
  466, 63, 3, 8, 17, 261, 24, 27, 40, 47, 86, 94, 96, 102, 124, 164, 173, 267,
])
// A display preference must not change a warning decision or the policy stamp.
const {
  hideLockedKey,
  previousHideLocked,
  readPreference,
} = require('../settings/settings-keys.cjs')
function readHideLocked() {
  try {
    return readPreference(config, hideLockedKey, previousHideLocked, false) === true
  } catch {
    return false
  }
}
const { useSelector } = require('react-redux')
const expeditionProvider = require('../services/expedition-provider.cjs')
const { inventorySelector } = require('../state/inventory.cjs')
// Local Poi artwork first. Only a visible ship may fall back to a remodel portrait
// on Poi's current game server. Equipment icons and cards remain local.
const servers = new Set(require('../data/servers.json'))
let images = null,
  icons = null
try {
  images = require('views/utils/ship-img')
} catch {}
try {
  icons = require('views/utils/slotitem-icon')
} catch {}
const local = (v) =>
  typeof v === 'string' &&
  (/^file:\/\//i.test(v) || /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v))
    ? v
    : null
const style = require('../styles/settings-style.cjs')
function equipmentImage(row) {
  try {
    const icon = row.icon != null ? local(icons?.getSlotitemIcon(row.icon)?.src) : null
    return icon ?? local(images?.getSlotItemImgPath(row.id, 'card', undefined))
  } catch {
    return null
  }
}
// Keep the hover in this panel's document. A manual popover escapes the
// scrolling inventory without creating a second window or changing focus.
function showSourceTip(anchor, tip, heading, group, text, icon) {
  if (!tip?.showPopover || !anchor.isConnected) return
  const doc = anchor.ownerDocument,
    win = doc.defaultView
  const line = (tag, value) => {
    const node = doc.createElement(tag)
    node.textContent = value
    return node
  }
  const members = line('span', text)
  if (heading) {
    const header = line('strong', heading)
    if (icon) {
      const img = doc.createElement('img')
      img.alt = ''
      img.src = icon
      img.onerror = () => img.remove()
      header.prepend(img)
    }
    tip.replaceChildren(header, line('b', group), members)
  } else tip.replaceChildren(members)
  tip.showPopover()
  const a = anchor.getBoundingClientRect(),
    b = tip.getBoundingClientRect()
  const x = Math.max(8, Math.min(a.left, win.innerWidth - b.width - 8))
  const below = a.bottom + 6,
    above = a.top - b.height - 6
  const y = below + b.height <= win.innerHeight - 8 ? below : Math.max(8, above)
  tip.style.left = x + 'px'
  tip.style.top = y + 'px'
  const close = () => {
    if (tip.isConnected && tip.matches(':popover-open')) tip.hidePopover()
    for (const event of events) win.removeEventListener(event, dismiss, true)
  }
  const events = ['scroll', 'resize', 'blur', 'keydown', 'pointerdown']
  function dismiss(event) {
    if (event.type !== 'keydown' || event.key === 'Escape') close()
  }
  for (const event of events) win.addEventListener(event, dismiss, true)
  return close
}
function Thumbnail({ row }) {
  const src = React.useMemo(() => equipmentImage(row), [row.id, row.icon])
  const [failed, setFailed] = React.useState(false)
  React.useEffect(() => setFailed(false), [src])
  return (
    <div
      className={'gear-image' + (!src || failed ? ' empty' : '')}
      title={!src || failed ? t('Image unavailable') : undefined}
    >
      {src && !failed ? <img src={src} alt={''} onError={() => setFailed(true)} /> : '\u25a1'}
    </div>
  )
}
function cachedPortrait(id) {
  try {
    return local(images?.getShipImgPath(id, 'remodel', false, undefined))
  } catch {
    return null
  }
}
function serverPortrait(id, host, version) {
  try {
    if (!servers.has(host) || store.getState()?.info?.server?.ip !== host) return null
    const src = images?.getShipImgPath(id, 'remodel', false, host, version)
    if (local(src)) return src
    const url = new URL(src)
    const prefix = '/kcs2/resources/ship/remodel/' + String(id).padStart(4, '0') + '_'
    if (
      url.origin !== 'https://' + host ||
      url.username ||
      url.password ||
      url.hash ||
      !url.pathname.startsWith(prefix) ||
      !/^\d+\.png$/.test(url.pathname.slice(prefix.length)) ||
      (url.search && (!version || url.search !== '?version=' + version))
    )
      return null
    return url.href
  } catch {
    return null
  }
}
function ShipBanner({ id, host, version, offset }) {
  const ref = React.useRef(null)
  const cached = React.useMemo(() => cachedPortrait(id), [id, version])
  const [failed, setFailed] = React.useState(0)
  const [visible, setVisible] = React.useState(false)
  const needServer = failed === (cached ? 1 : 0) && servers.has(host)
  React.useEffect(() => {
    // The image itself may have no size on a cache miss. Observe the actual row.
    const row = ref.current?.parentElement,
      doc = row?.ownerDocument,
      Observer = doc?.defaultView?.IntersectionObserver
    if (!needServer || !row || !Observer) return
    let active = true,
      intersecting = false
    const sync = () => {
      if (!active) return
      setVisible(
        intersecting &&
          row.isConnected &&
          !doc.hidden &&
          (!row.checkVisibility ||
            row.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      )
    }
    const observer = new Observer(
      (entries) => {
        const entry = entries[entries.length - 1]
        intersecting = !!entry?.isIntersecting && entry.intersectionRatio > 0
        sync()
      },
      { threshold: [0, 0.001] }
    )
    observer.observe(row)
    doc.addEventListener('visibilitychange', sync)
    return () => {
      active = false
      observer.disconnect()
      doc.removeEventListener('visibilitychange', sync)
    }
  }, [needServer, host, id, version])
  const remote = React.useMemo(
    () => (needServer && visible ? serverPortrait(id, host, version) : null),
    [needServer, visible, id, host, version]
  )
  const src = cached && !failed ? cached : remote
  // Poi's avatar offset is expressed in units of the visible crop height.
  const shift = Number.isFinite(offset) ? offset : 0.555
  return (
    <div
      ref={ref}
      style={{ '--offset': shift }}
      className={'image ' + (src ? 'rv-remodel' : 'empty')}
      title={src ? undefined : t('Image unavailable')}
    >
      {src ? (
        <img
          key={src}
          src={src}
          alt={''}
          referrerPolicy="no-referrer"
          onError={() => setFailed(failed + 1)}
        />
      ) : (
        '\u25a1'
      )}
    </div>
  )
}

// Categories use equipment types (api_type[2]). The icon is only artwork.
// Group related subtypes on the bar while keeping detailed names on the cards.
const equipmentGroups = [
  ['Small guns', 'SG', [1]],
  ['Medium guns', 'MG', [2]],
  ['Large guns', 'LG', [3, 38]],
  ['Torpedoes', 'TP', [5, 22, 32]],
  ['Carrier fighters', 'CF', [6]],
  ['Dive bombers', 'DB', [7]],
  ['Torpedo bombers', 'TB', [8, 58]],
  ['Carrier reconnaissance', 'CR', [9, 94]],
  ['Jet aircraft', 'Jet', [57, 56]],
  ['Seaplane reconnaissance', 'SR', [10, 85]],
  ['Seaplane bombers', 'SB', [11]],
  ['Seaplane fighters', 'SF', [45]],
  ['Large flying boats', 'FB', [41]],
  ['Radar', 'RD', [12, 13, 51, 93]],
  ['Anti-submarine', 'ASW', [14, 15, 40]],
  ['Secondary guns', 'Sec', [4, 81, 95]],
  ['Anti-aircraft guns', 'AA', [21]],
  ['Landing craft and transport', 'LC', [24, 30, 46, 50, 52]],
  ['Land-based attack aircraft and heavy bombers', 'LB', [47, 53, 91]],
  ['Land-based fighters', 'LF', [48]],
  ['Land-based reconnaissance', 'LR', [49]],
  ['Other', '…', []],
]
const groupByType = new Map(equipmentGroups.flatMap(([key, , types]) => types.map((t) => [t, key])))
const equipmentKeys = equipmentGroups.map(([key]) => key)
function equipmentIndex(gear) {
  const byId = new Map(),
    byType = new Map()
  for (const g of gear) {
    byId.set(g.id, g)
    if (g.gameType && g.icon && !byType.has(g.gameType)) byType.set(g.gameType, g.icon)
  }
  const typeOf = (id) => byId.get(id)?.gameType ?? UI.gearHint(id)?.type
  return { byId, group: (id) => groupByType.get(typeOf(id)) ?? 'Other', byType }
}
function equipmentBar(index, selection, change, revision, disabled) {
  const all = selection === null
  const button = (label, on, click, child) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={click}
    >
      {child}
    </button>
  )
  return (
    <div className="rv-type-bar" role="group" aria-label={t('Equipment types')}>
      {button(t('All types'), all, () => change(all ? [] : null), t('ALL'))}
      {equipmentGroups.map(([key, short, types]) => {
        const label = L.type(key),
          active = selection ?? equipmentKeys,
          on = active.includes(key)
        const toggle = () => {
          const next = on ? active.filter((k) => k !== key) : [...active, key]
          change(next.length === equipmentKeys.length ? null : next)
        }
        let src
        for (const t of types) {
          const icon = index.byType.get(t)
          if (!icon) continue
          try {
            src = local(icons?.getSlotitemIcon(icon)?.src)
          } catch {}
          if (src) break
        }
        const image = src ? (
          <img
            key={revision + '-' + src}
            src={src}
            alt={''}
            onError={(x) => {
              x.currentTarget.hidden = true
            }}
          />
        ) : null
        return button(
          label,
          on,
          toggle,
          <span className="rv-type-face">
            {image}
            <span>{short}</span>
          </span>
        )
      })}
    </div>
  )
}
function PolicyPanel({ busy, armed = false, inactive = false, member, canSave, onSave }) {
  const mask = React.useContext(MaskingPanel.Context)
  const [first] = React.useState(() => {
    const p = policy.read(config, member)
    return {
      draft: p ?? policy.read(config, member, true) ?? policy.defaults(),
      message: p ? '' : 'Your saved settings are invalid or unreadable.',
    }
  })
  const [draft, setDraft] = React.useState(first.draft),
    [message, setMessage] = React.useState(first.message),
    [requestedTab, setTab] = React.useState(mask?.selected ? 'masking' : 'general'),
    [query, setQuery] = React.useState(''),
    [iconRevision, setIconRevision] = React.useState(0),
    [selectedOnly, setSelectedOnly] = React.useState(false),
    [page, setPage] = React.useState(0)
  const [type, setType] = React.useState(null),
    [filterOpen, setFilterOpen] = React.useState(false)
  const [saving, setSaving] = React.useState(false),
    [retry, setRetry] = React.useState(false),
    savingRef = React.useRef(false),
    draftRef = React.useRef(first.draft),
    mounted = React.useRef(false)
  React.useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const selectInventory = React.useMemo(inventorySelector, [])
  const data = useSelector(selectInventory)
  const plugins = useSelector((stock) => stock.plugins)
  const companionOptions = React.useMemo(
    () => expeditionProvider.installedProviders({ plugins }),
    [plugins]
  )
  const providerId = useSelector(
    (stock) => expeditionProvider.preference(stock, draft.expeditionProvider).id
  )
  const providerName = companionOptions.find((p) => p.id === providerId)?.name
  const providerTarget = useSelector((stock) =>
    expeditionProvider.threshold(
      stock,
      expeditionProvider.preference(stock, draft.expeditionProvider).id,
      draft.greatSuccessThreshold
    )
  )
  const versions = React.useMemo(() => {
    const map = new Map()
    for (const ship of Object.values(data.shipgraph ?? {})) {
      const v = ship?.api_version?.[0]
      if (/^\d{1,12}$/.test(String(v))) map.set(ship.api_id, String(v))
    }
    return map
  }, [data.shipgraph])
  function shipBanner(id) {
    if (!Number.isSafeInteger(id) || id < 1 || id >= 1500) return null
    const host = servers.has(data.server) ? data.server : null,
      version = versions.get(id)
    return (
      <ShipBanner
        key={[id, host, version].join(':')}
        id={id}
        host={host}
        version={version}
        offset={data.offsets?.[id]?.normal}
      />
    )
  }
  const catalog = React.useMemo(
    () => C.catalog(data.ships, data.gear, data.ownedShips, data.ownedGear, UI),
    [data]
  )
  const grouped = React.useMemo(
    () => C.groups(catalog, data.ownedShips, data.ownedGear),
    [catalog, data]
  )
  const equipIndex = React.useMemo(() => equipmentIndex(catalog.gear), [catalog])
  React.useEffect(() => icons?.subscribeSlotitemIconMap?.(() => setIconRevision((v) => v + 1)), [])
  const listRef = React.useRef(null)
  const [expanded, setExpanded] = React.useState(null)
  const [hideLocked, setHideLocked] = React.useState(readHideLocked)
  function changeHideLocked(value) {
    setHideLocked(value)
    resetPage()
    try {
      config.set(hideLockedKey, value)
    } catch {
      setMessage('Couldn’t save Hide locked. The change applies only to this panel.')
    }
  }
  // Only rare equipment selections need explicit permission while monitoring.
  const visible = (k) =>
    k === 'masking'
      ? mask?.visible === true
      : k === 'protection'
      ? draft.EQ02
      : k === 'rewards'
      ? draft.remodelProtection
      : true
  const tab = visible(requestedTab) ? requestedTab : 'general'
  const rarePage = tab === 'protection',
    needsEdit = armed && rarePage
  const [editing, setEditing] = React.useState(false),
    editRef = React.useRef(false)
  const locked = inactive || (needsEdit && !editing)
  const tipRef = React.useRef(null),
    closeTip = React.useRef(null)
  function dismissTip() {
    closeTip.current?.()
    closeTip.current = null
  }
  React.useEffect(() => dismissTip, [tab, expanded, page, query, type, hideLocked, data])
  function sourceTip(item, group, detail) {
    const show = (event) => {
      dismissTip()
      closeTip.current = showSourceTip(
        event.currentTarget,
        tipRef.current,
        L.equipment(item?.name),
        group,
        detail,
        item ? equipmentImage(item) : null
      )
    }
    return {
      onMouseEnter: show,
      onMouseLeave: dismissTip,
      onFocus: show,
      onBlur: dismissTip,
      'aria-label': t('{group} — {details}', { group, details: detail }),
    }
  }
  function toggleEditing() {
    if (!needsEdit || busy || savingRef.current || !mounted.current || !canSave()) return
    editRef.current = !editing
    setEditing(editRef.current)
    if (!retry && message === 'Changes saved.') setMessage('')
  }
  function mayWrite() {
    return (
      !locked &&
      (!needsEdit || editRef.current) &&
      mounted.current &&
      !busy &&
      !savingRef.current &&
      canSave()
    )
  }
  const display = React.useMemo(() => UI.displayGroups(grouped, hideLocked), [grouped, hideLocked])
  const countLabel = (total, shown) =>
    shown < total
      ? t('{total} owned · {shown} shown', { total, shown })
      : t('{total} owned', { total })
  async function persist(next) {
    if (!mayWrite()) return
    if (!policy.validate(next)) {
      setRetry(false)
      setMessage(
        policy.SAURY_RESERVE_AVAILABLE
          ? 'Changes not saved. Check your settings. Set aside at least 1 saury when the reserve is on.'
          : 'Changes not saved. Check your settings.'
      )
      return
    }
    savingRef.current = true
    setSaving(true)
    setRetry(false)
    setMessage('Saving changes…')
    let result
    try {
      result = await (onSave ? onSave(next) : policy.writeVerified(config, next, member))
    } catch {
      result = 'READBACK_FAILED'
    }
    if (!mounted.current) return
    savingRef.current = false
    setSaving(false)
    setRetry(result !== 'SAVED' && result !== 'INVALID')
    setMessage(
      {
        INVALID: 'Invalid settings. Changes not saved.',
        WRITE_FAILED: 'Couldn’t save changes. Check the verifier status and try again.',
        READBACK_FAILED:
          'Couldn’t confirm the save. While the verifier is on, affected requests will be canceled. Try again.',
        BUSY: 'Another save is in progress. Try again shortly.',
        SAVED: 'Changes saved.',
      }[result] ?? 'Couldn’t confirm the save. Try again.'
    )
  }
  const update = (fn) => {
    if (!mayWrite()) return
    const next = fn(draftRef.current)
    draftRef.current = next
    setDraft(next)
    return persist(next)
  }
  const set = (k, v) => update((p) => ({ ...p, [k]: v }))
  const selected = (r) =>
    tab === 'ships'
      ? Boolean(
          draft.shipTotalFloors[r.id] ||
            draft.shipAcquisitionSelection.exact.includes(r.id) ||
            draft.shipAcquisitionSelection.families.includes(r.family)
        )
      : Boolean(draft.gearTotalFloors[r.id] || draft.gearKeepAll.includes(r.id))
  const { box, settingBox, number, option, group } = controls(locked)
  const shipSet = (kind, id, enabled) =>
    update((p) => ({
      ...p,
      shipAcquisitionSelection: {
        ...p.shipAcquisitionSelection,
        [kind]: C.toggle(p.shipAcquisitionSelection[kind], id, enabled),
      },
    }))
  const row = farmingRow({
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
  })
  const knownShips = new Set([
      ...catalog.ships.map((r) => r.id),
      ...grouped.ships.flatMap((g) => g.forms.map((f) => f.id)),
    ]),
    knownFamilies = new Set(catalog.ships.map((r) => r.family)),
    knownGear = new Set(catalog.gear.map((r) => r.id))
  const copyKeys = { ships: 'shipCopies', gear: 'gearCopies' }
  const hasCopy = (kind, c) =>
    draft[copyKeys[kind]].some((x) => x.id === c.id && x.master === c.master)
  const copyChange = (kind, c, v) =>
    update((p) => ({ ...p, [copyKeys[kind]]: C.copyToggle(p[copyKeys[kind]], c, v) }))
  const availableShip = new Set(
    grouped.ships.flatMap((g) => g.forms.flatMap((f) => f.copies.map((c) => c.id + ':' + c.master)))
  )
  const availableGear = new Set(
    grouped.gear.flatMap((g) => g.copies.map((c) => c.id + ':' + c.master))
  )
  const unavailable = [
    ...Object.keys(draft.shipTotalFloors).filter((k) => !knownShips.has(Number(k))),
    ...Object.keys(draft.gearTotalFloors).filter((k) => !knownGear.has(Number(k))),
    ...draft.gearKeepAll.filter((k) => !knownGear.has(k)),
    ...draft.shipAcquisitionSelection.exact.filter((k) => !knownShips.has(k)),
    ...draft.shipAcquisitionSelection.families.filter((k) => !knownFamilies.has(k)),
    ...draft.shipCopies.filter((c) => !availableShip.has(c.id + ':' + c.master)),
    ...draft.gearCopies.filter((c) => !availableGear.has(c.id + ':' + c.master)),
  ].length
  function copyRows(kind, form, all = form.allCopies) {
    return form.copies.map((c, i) => (
      <label key={c.id} className="copy">
        <input
          type="checkbox"
          disabled={locked || !member}
          checked={hasCopy(kind, c)}
          onChange={(x) => copyChange(kind, c, x.target.checked)}
        />
        <span>
          {t(kind === 'ships' ? 'Copy {index}' : 'Item {index}', {
            index: all.indexOf(c) >= 0 ? all.indexOf(c) + 1 : i + 1,
          })}
        </span>
        <strong className={kind === 'gear' && c.stars ? 'gear-star' : ''}>
          {kind === 'ships'
            ? 'Lv. ' + (c.lv ?? '?')
            : c.stars === 10
            ? t('★ MAX')
            : '★ ' + (c.stars ?? '?')}
        </strong>
        <small>
          {c.locked === 1 ? t('Locked') : c.locked === 0 ? t('Unlocked') : t('Lock status unknown')}
        </small>
        {kind === 'gear' && (
          <small>{L.assignment(c.assignment) ?? t('No ship assignment found')}</small>
        )}
      </label>
    ))
  }
  function formRow(kind, f) {
    const key = kind === 'ships' ? 'shipTotalFloors' : 'gearTotalFloors',
      n = f.allCopies.length,
      value = draft[key][f.id] ?? 0,
      unknown =
        f.countUnknown ||
        !(kind === 'ships' ? Array.isArray(data.ownedShips) : Array.isArray(data.ownedGear))
    return (
      <details key={f.id} className={'form' + (!n ? ' unowned' : '')}>
        <summary className="form-head">
          <span className="form-title">
            <strong title={f.name}>{f.name}</strong>
            <small>{unknown ? t('Count unavailable') : countLabel(n, f.copies.length)}</small>
            {UI.formHint(f.id)?.guide && (
              <span className="acquisition-guide" title={L.guide(UI.formHint(f.id).guide)}>
                {L.guide(UI.formHint(f.id).guide)}
              </span>
            )}
          </span>
          {number(
            t('Keep at least'),
            value,
            (v) => update((p) => ({ ...p, [key]: C.floor(p[key], f.id, v) })),
            n,
            0,
            n === 0 && value === 0
          )}
          {settingBox(
            t('Keep all copies'),
            draft.shipAcquisitionSelection.exact.includes(f.id),
            (v) => shipSet('exact', f.id, v),
            n === 0 && !draft.shipAcquisitionSelection.exact.includes(f.id)
          )}
          <span className={n ? 'chevron' : ''} />
        </summary>
        {value > n && <small role="status">{t('You have fewer than the minimum you set.')}</small>}
        {n > 0 && <div className="copies">{copyRows(kind, f)}</div>}
      </details>
    )
  }
  function gearBody(g) {
    const n = g.allCopies.length,
      value = draft.gearTotalFloors[g.id] ?? 0,
      unknown = g.countUnknown || !Array.isArray(data.ownedGear),
      stars = [...new Set(g.copies.map((c) => c.stars))].sort((a, b) => (b ?? -1) - (a ?? -1))
    return (
      <div className="family-body">
        <div className="gear-quantity">
          <div className="gear-keep">
            {number(
              t('Keep at least'),
              value,
              (v) =>
                update((p) => ({ ...p, gearTotalFloors: C.floor(p.gearTotalFloors, g.id, v) })),
              n,
              0,
              n === 0 && value === 0
            )}
            {settingBox(t('Keep all copies'), draft.gearKeepAll.includes(g.id), (v) =>
              update((p) => ({ ...p, gearKeepAll: C.toggle(p.gearKeepAll, g.id, v) }))
            )}
          </div>
          {renderHints(UI.gearHint(g.id)?.details)}
        </div>
        {value > n && <small role="status">{t('You have fewer than the minimum you set.')}</small>}
        {unknown && <small role="status">{t('Count unavailable')}</small>}
        {stars.map((star) => {
          const copies = g.copies.filter((c) => c.stars === star)
          return (
            <details className="form gear-improvement" key={String(star)}>
              <summary className="form-head">
                <span className="form-title">
                  <strong className={star ? 'gear-star' : ''}>
                    {star === 10
                      ? t('★ MAX')
                      : star
                      ? '★ ' + star
                      : star === 0
                      ? t('Unimproved')
                      : t('Improvement level unknown')}
                  </strong>
                  <small>
                    {countLabel(g.allCopies.filter((c) => c.stars === star).length, copies.length)}
                  </small>
                </span>
                <span className="chevron" />
              </summary>
              <div className="copies">{copyRows('gear', { copies }, g.allCopies)}</div>
            </details>
          )
        })}
      </div>
    )
  }
  function ownedRow(g) {
    const isShip = tab === 'ships',
      key = isShip ? g.key : 'gear:' + g.id,
      open = expanded === key,
      forms = isShip ? g.forms : [g],
      count = isShip ? g.count : g.allCopies.length,
      shownCount = forms.reduce((n, f) => n + f.copies.length, 0),
      picked = forms.reduce((n, f) => n + f.copies.filter((c) => hasCopy(tab, c)).length, 0),
      protectedRow = isShip
        ? draft.shipAcquisitionSelection.families.includes(g.family) ||
          forms.some((f) => selected(f) || f.copies.some((c) => hasCopy(tab, c)))
        : selected(g) || picked > 0,
      hint = isShip ? UI.shipHint(g.family ?? g.display.id) : UI.gearHint(g.id)
    return (
      <div
        key={key}
        className={'family' + (open ? ' open' : '') + (protectedRow ? ' protected' : '')}
      >
        <button
          type="button"
          className="family-head"
          aria-expanded={open}
          onClick={() => setExpanded(open ? null : key)}
        >
          {isShip ? shipBanner(g.display.id) : <Thumbnail row={g} />}
          <span className="family-namebox">
            <strong className="ship-name">{g.name}</strong>
            {isShip && (
              <span className="family-names">
                {forms.map((f) => f.name).join(' / ') +
                  (g.missingForms
                    ? ' / ' + t('Forms without names · {count}', { count: g.missingForms })
                    : '')}
              </span>
            )}
            {hint?.guide && (
              <span className="acquisition-guide" title={isShip ? undefined : L.guide(hint.guide)}>
                {L.guide(hint.guide)}
              </span>
            )}
          </span>
          {protectedRow && <span className="status">{t('Keep')}</span>}
          <span className="owned">{countLabel(count, shownCount)}</span>
          {picked > 0 && <span className="status">{t('{count} selected', { count: picked })}</span>}
          <span className="chevron" />
        </button>
        {open &&
          (isShip ? (
            <div className="family-body">
              <div className="gear-quantity ship-quantity">
                {g.family !== null &&
                  settingBox(
                    t('Keep all copies across all forms'),
                    draft.shipAcquisitionSelection.families.includes(g.family),
                    (v) => shipSet('families', g.family, v),
                    g.count === null ||
                      (g.count === 0 && !draft.shipAcquisitionSelection.families.includes(g.family))
                  )}
                {renderHints(hint?.details)}
              </div>
              {forms.map((f) => formRow(tab, f))}
            </div>
          ) : (
            gearBody(g)
          ))}
      </div>
    )
  }
  function renderHints(details) {
    return details?.length ? (
      <div className="gear-acquisition">
        {L.details(details).map((d, i) => (
          <div key={i} className="gear-route">
            <strong>
              {d.text || d.groups?.length
                ? t('{source} — {details}', { source: d.heading, details: '' })
                : d.heading}
            </strong>
            {d.text}
            {(d.groups ?? []).map(L.group).map((g, j) => (
              <React.Fragment key={j}>
                {j ? ' / ' : ''}
                {g.members.length ? (
                  <span
                    className="class-source"
                    tabIndex={0}
                    {...sourceTip(null, g.name, g.members.join(' / '))}
                  >
                    {g.name}
                  </span>
                ) : (
                  g.name
                )}
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
    ) : null
  }

  const inventory = tab === 'ships' || tab === 'gear'
  const equipmentTab = tab === 'gear' || tab === 'protection' || tab === 'rewards'
  const matchesEquipment = (g) => type === null || type.includes(equipIndex.group(g.id))
  const resetPage = () => {
    setPage(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }
  const ownedRows = tab === 'ships' ? display.ships : display.gear
  const shown = !inventory
    ? []
    : UI.matching(ownedRows, tab, { query, type: tab === 'ships' ? type : null })
        .filter((g) => tab === 'ships' || matchesEquipment(g))
        .filter(
          (g) =>
            !selectedOnly ||
            (tab === 'ships'
              ? draft.shipAcquisitionSelection.families.includes(g.family) ||
                g.forms.some((f) => selected(f) || f.copies.some((c) => hasCopy(tab, c)))
              : selected(g) || g.copies.some((c) => hasCopy(tab, c)))
        )
  const tabs = {
    general: t('General'),
    ships: t('Ships'),
    gear: t('Equipment'),
    protection: t('Rare Equipment'),
    rewards: t('Equipment Farming'),
    masking: t('Sortie Masking'),
  }
  const selectTab = (k) => {
    if (!visible(k)) return
    if (rarePage && k !== tab) {
      editRef.current = false
      setEditing(false)
    }
    setTab(k)
    mask?.setSelected(k === 'masking')
    setExpanded(null)
    resetPage()
    setQuery('')
    setType(null)
    setFilterOpen(false)
    setSelectedOnly(false)
  }
  React.useEffect(() => {
    if (mask?.request && mask.visible) {
      selectTab('masking')
      mask.consumeRequest()
    }
  }, [mask?.request, mask?.visible])
  const filterable = ['ships', 'gear', 'rewards', 'protection'].includes(tab)
  const protection =
    tab === 'protection'
      ? UI.protectedList
          .filter(matchesEquipment)
          .filter(
            (g) =>
              !query.trim() || g.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
          )
          .sort(UI.compareGear)
      : []
  // A search can recover a saved minimum outside the shortlist without exposing
  // unselected equipment or changing the default list or warning policy.
  const farmingRows =
    tab === 'rewards'
      ? catalog.rewards.filter(
          (r) =>
            farmingEquipment.has(r.id) ||
            (query.trim() && C.activeFloor(draft.remodelOpportunitySelection, r.id))
        )
      : []
  const rewards = C.filter(farmingRows, query, false).filter(matchesEquipment).sort(UI.compareGear)
  const paged = tab === 'rewards' ? rewards : tab === 'protection' ? protection : shown
  const pageSize = 30,
    pages = Math.max(1, Math.ceil(paged.length / pageSize)),
    activePage = Math.min(page, pages - 1)
  const filterTypes = UI.shipTypes
  const shipFilterGroups = {
    Battleships: ['Battleship', 'Fast battleship', 'Aviation battleship'],
    Carriers: ['Standard carrier', 'Light carrier', 'Armored carrier'],
    'Heavy cruisers': ['Heavy cruiser', 'Aviation cruiser'],
    'Light cruisers': ['Light cruiser', 'Torpedo cruiser', 'Training cruiser'],
    Destroyers: ['Destroyer'],
    Submarines: ['Submarine', 'Submarine carrier', 'Submarine tender'],
    'Coastal defense': ['Coastal defense ship'],
    Auxiliaries: [
      'Seaplane tender',
      'Repair ship',
      'Supply ship',
      'Amphibious assault ship',
      'Fleet oiler',
      'Auxiliary ship',
    ],
  }
  const typeChange = (members) => {
    const active = type ?? filterTypes
    const remove = members.every((x) => active.includes(x))
    const next = remove
      ? active.filter((x) => !members.includes(x))
      : [...new Set([...active, ...members])]
    setType(next.length === filterTypes.length ? null : next)
    setPage(0)
  }
  const chip = (label, members) => {
    const active = type ?? filterTypes
    const on = members.every((x) => active.includes(x))
    const partial = !on && members.some((x) => active.includes(x))
    return (
      <button
        key={label}
        type="button"
        aria-pressed={on}
        className={partial ? 'partial' : ''}
        onClick={() => typeChange(members)}
      >
        {L.type(label)}
      </button>
    )
  }
  const filterPopup = () => (
    <div className="filter-wrap">
      <button type="button" aria-expanded={filterOpen} onClick={() => setFilterOpen(!filterOpen)}>
        {t('Ship types ▾')}
      </button>
      {filterOpen && (
        <section className="popup" aria-label={t('Choose types')}>
          <h2>{t('Ship types')}</h2>
          <div className="chips">
            <button
              type="button"
              aria-pressed={type === null}
              onClick={() => {
                setType(type === null ? [] : null)
                setPage(0)
              }}
            >
              {t('All')}
            </button>
            {Object.entries(shipFilterGroups)
              .map(([k, v]) => [k, v.filter((x) => filterTypes.includes(x))])
              .filter(([, v]) => v.length)
              .map(([k, v]) => chip(k, v))}
          </div>
          <hr />
          <div className="chips">{filterTypes.map((t) => chip(t, [t]))}</div>
          <div className="popup-footer">
            <button type="button" onClick={() => setFilterOpen(false)}>
              {t('Done')}
            </button>
          </div>
        </section>
      )}
    </div>
  )
  const pref = (key, label, desc) => option(label, desc, draft[key], (v) => set(key, v))
  const materialPref = (key, label, desc) =>
    option(label, desc, draft.SHIP07 && draft[key], draft.SHIP07 ? (v) => set(key, v) : null)
  const general = (
    <section className="general">
      <div>
        <p className="rv-warning-note">
          {armed
            ? t('Changing settings cancels pending requests.')
            : inactive
            ? t('Turn on the verifier to edit these settings.')
            : t('RV won’t overwrite settings it can’t read.')}
        </p>
      </div>
      {group(
        t('Fleet Operations'),
        pref(
          'SORT01',
          t('Heavy Damage (大破)'),
          t('Check for heavily damaged ships before a sortie and before advancing.')
        ),
        pref(
          'skipTaiha22B',
          t('Noncombat Endpoints'),
          t(
            'Skip heavy, moderate and minor damage warnings if RV confirms the next move ends the sortie at a harbor or resource node. Applies only at 1-6 B/D, 2-2 B, 2-4 E, 3-1 B, 3-2 A, 5-6 H and 7-2 J.'
          )
        ),
        pref(
          'damageControl',
          t('Damage Control'),
          t(
            'If RV confirms a heavily damaged ship still has a Damage Control Team or Repair Goddess equipped, skip that ship’s advance warning.'
          )
        ),
        pref(
          'SORTIE_SUPPLIES',
          t('Sortie Supplies'),
          t('Warn before a sortie if any departing ship needs fuel or ammunition.')
        ),
        pref(
          'EXPED01',
          t('Expedition Supplies'),
          t('Warn before an expedition if any ship needs fuel or ammunition.')
        ),
        pref(
          'EXPED_REQUIREMENTS',
          t('Expedition Requirements'),
          t('Check fleet composition, levels and known expedition requirements.')
        ),
        option(
          t('Expedition Great Success'),
          t(
            'Warn if the companion estimate is below the selected Great Success target or cannot be verified.'
          ),
          draft.EXPED_GREAT_SUCCESS,
          (v) => set('EXPED_GREAT_SUCCESS', v),
          providerId === 'ezexped' ? (
            <small>
              {providerTarget === null
                ? t('{provider} target unavailable', { provider: providerName })
                : t('{provider} target: {required}%', {
                    provider: providerName,
                    required: providerTarget,
                  })}
            </small>
          ) : (
            number(
              t('Target (%)'),
              draft.greatSuccessThreshold,
              (v) => set('greatSuccessThreshold', v),
              100,
              1,
              !draft.EXPED_GREAT_SUCCESS
            )
          )
        ),
        companionOptions.length > 0 && (
          <div className="option-row" key="expedition-provider">
            <div className="option-copy">
              <strong>{t('Expedition Result Provider')}</strong>
              <small>
                {t('Optional. RV keeps its independent checks even without a companion plugin.')}
              </small>
            </div>
            <label>
              <select
                aria-label={t('Expedition Result Provider')}
                value={
                  companionOptions.some((p) => p.id === draft.expeditionProvider)
                    ? draft.expeditionProvider
                    : 'auto'
                }
                disabled={locked}
                onChange={(e) => set('expeditionProvider', e.target.value)}
              >
                <option value="auto">
                  {t('Automatic ({provider} first)', { provider: companionOptions[0].name })}
                </option>
                {companionOptions.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )
      )}
      {group(
        t('Additional Sortie Checks'),
        option(
          t('Moderate Damage'),
          t('Warn before advancing when the chosen number of ships are moderately damaged.'),
          draft.MODERATE_DAMAGE,
          (v) => set('MODERATE_DAMAGE', v),
          number(
            t('Ships'),
            draft.moderateThreshold,
            (v) => set('moderateThreshold', v),
            12,
            1,
            !draft.MODERATE_DAMAGE
          )
        ),
        option(
          t('Minor Damage'),
          t('Warn before advancing when the chosen number of ships are lightly damaged.'),
          draft.MINOR_DAMAGE,
          (v) => set('MINOR_DAMAGE', v),
          number(
            t('Ships'),
            draft.minorThreshold,
            (v) => set('minorThreshold', v),
            12,
            1,
            !draft.MINOR_DAMAGE
          )
        ),
        option(
          t('Morale'),
          t('Warn before departure based on observed fatigue.'),
          draft.MORALE,
          (v) => set('MORALE', v),
          settingBox(
            t('Include orange fatigue'),
            draft.moraleThreshold === 30,
            (v) => set('moraleThreshold', v ? 30 : 20),
            !draft.MORALE
          )
        ),
        pref(
          'EMPTY_SHIP',
          t('Unequipped Ships'),
          t('Warn before departure if a ship has no equipment.')
        ),
        pref(
          'EMPTY_SLOTS',
          t('Empty Equipment Slots'),
          t('Warn before departure if ordinary equipment slots are empty.')
        )
      )}
      {group(
        t('Consumable Items'),
        pref(
          'ribbonProtection',
          t('Sea-colored Ribbon (海色リボン)'),
          t('Warn before using a Sea-colored Ribbon.')
        ),
        pref(
          'sashProtection',
          t('White Tasuki (白たすき)'),
          t('Warn before using a White Tasuki.')
        ),
        option(
          t('Saury Reserve (秋刀魚)'),
          t('Warn before using any of the saury you set aside for quests.'),
          policy.SAURY_RESERVE_AVAILABLE && draft.sauryEnabled,
          policy.SAURY_RESERVE_AVAILABLE ? (v) => set('sauryEnabled', v) : null,
          number(
            t('Keep at least'),
            draft.sauryFloor,
            (v) => {
              if (policy.SAURY_RESERVE_AVAILABLE)
                return update((p) => ({ ...p, sauryFloor: v, sauryEnabled: v > 0 }))
            },
            4096,
            0,
            !policy.SAURY_RESERVE_AVAILABLE
          )
        )
      )}
      {group(
        t('Ship Rules'),
        option(
          t('All Forms Combined'),
          t('Count all forms of a ship together. Warn before you lose the last one.'),
          draft.SHIP01,
          (v) => update((p) => ({ ...p, SHIP01: v, SHIP01_EXACT: v ? false : p.SHIP01_EXACT }))
        ),
        option(
          t('Each Form Separately'),
          t('Count each form separately. Warn before you lose the last ship of any form.'),
          draft.SHIP01_EXACT,
          (v) => update((p) => ({ ...p, SHIP01_EXACT: v, SHIP01: v ? false : p.SHIP01 }))
        ),
        pref(
          'shipProtection',
          t('Ships to Keep'),
          t(
            'Warn if you’re about to dismantle a ship marked to keep on the Ships tab or use it for modernization.'
          )
        ),
        option(
          t('Ship Level'),
          t(
            'Warn if you’re about to dismantle a ship at or above this level or use it for modernization.'
          ),
          draft.SHIP03,
          (v) => set('SHIP03', v),
          number(
            t('Level'),
            draft.shipLevelThreshold,
            (v) => set('shipLevelThreshold', v),
            999,
            1,
            !draft.SHIP03
          )
        ),
        pref(
          'SHIP07',
          t('Modernization Materials'),
          t(
            'Warn before dismantling Maruyu or coastal defense ships, or using them for modernization. For Kamoi and Mizuho, warn only when used for modernization.'
          )
        ),
        <div key="special-options" className="special-options">
          {materialPref('maruyuProtection', t('Maruyu (まるゆ)'), t('Increases Luck.'))}
          {materialPref(
            'deProtection',
            t('Coastal Defense Ships (海防艦)'),
            t('May increase Luck, HP or ASW.')
          )}
          {materialPref(
            'hpMaterialProtection',
            t('Kamoi / Mizuho (神威 / 瑞穂)'),
            t('Warn before using either ship for modernization. Eligible ships may gain HP.')
          )}
        </div>,
        option(
          t('Equipment Farming'),
          t(
            'Warn if you’re about to dismantle a ship reserved for equipment farming or use it for modernization.'
          ),
          draft.remodelProtection,
          (v) => set('remodelProtection', v),
          draft.remodelProtection && (
            <button type="button" onClick={() => selectTab('rewards')}>
              {t('Configure')}
            </button>
          )
        )
      )}
      {group(
        t('Equipment Rules'),
        option(
          t('Keep One of Each'),
          t('Warn before you scrap or use up the last copy of an item.'),
          draft.EQ01,
          (v) => set('EQ01', v)
        ),
        pref(
          'gearProtection',
          t('Equipment to Keep'),
          t('Warn before you lose an item marked to keep on the Equipment tab.')
        ),
        option(
          t('Hard-to-Replace Equipment'),
          t('Warn before you lose an item selected on the Rare Equipment tab.'),
          draft.EQ02,
          (v) => set('EQ02', v),
          draft.EQ02 && (
            <button type="button" onClick={() => selectTab('protection')}>
              {t('View list')}
            </button>
          )
        ),
        option(
          t('Improved Equipment'),
          t('Warn before scrapping, consuming or converting equipment improved to ★6 or higher.'),
          draft.EQ04,
          (v) => set('EQ04', v)
        )
      )}
      {group(
        t('Other Warnings'),
        pref(
          'uncertainConsumption',
          t('Uncertain Equipment Loss'),
          t(
            'If you choose to scrap equipment during dismantling or modernization, warn when RV can’t verify what’s equipped.'
          )
        )
      )}
    </section>
  )
  const tabKeys = Object.keys(tabs).filter(visible)
  const instructions = {
    general: t('Choose when to show warnings.'),
    ships: t('Set a minimum or pick individual ships to keep.'),
    gear: t('Set a minimum or pick individual items to keep.'),
    protection: t('Choose which rare items to keep, including event and ranking rewards.'),
    rewards: t(
      'Set how many ships to keep for each item. Hover over a remodel target to see which earlier forms count.'
    ),
  }
  const protector = (g) => {
    const reason = L.reason(g)
    return (
      <label key={g.id} className="protect-entry">
        <input
          type="checkbox"
          disabled={locked}
          checked={!draft.protectedEquipmentExcluded.includes(g.id)}
          aria-label={t('Keep {name}', { name: L.equipment(g.name) })}
          onChange={(x) =>
            update((p) => ({
              ...p,
              protectedEquipmentExcluded: C.toggle(
                p.protectedEquipmentExcluded,
                g.id,
                !x.target.checked
              ),
            }))
          }
        />
        <Thumbnail row={{ ...g, icon: equipIndex.byId.get(g.id)?.icon ?? null }} />
        <span className="protect-name">
          <strong>{L.equipment(g.name)}</strong>
          {reason && (
            <span className="protect-reason" title={reason}>
              {reason}
            </span>
          )}
        </span>
        <small>
          {draft.protectedEquipmentExcluded.includes(g.id)
            ? t('Unselected')
            : draft.EQ02
            ? t('Selected')
            : t('Selected (rule off)')}
        </small>
      </label>
    )
  }
  return (
    <div className="rv-settings">
      <style>{style}</style>
      <div ref={tipRef} className="class-tooltip" role="tooltip" popover="manual" />
      <div className="rv-settings-frame">
        <header>
          <div className="tabs">
            {tabKeys.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={tab === k}
                className={tab === k ? 'active' : ''}
                disabled={k !== 'masking' && (busy || saving)}
                onClick={() => selectTab(k)}
              >
                {tabs[k]}
              </button>
            ))}
          </div>
        </header>
        {equipmentTab &&
          equipmentBar(
            equipIndex,
            type,
            (value) => {
              setType(value)
              resetPage()
            },
            iconRevision,
            busy || saving
          )}
        <main
          className="rv-settings-scroll"
          ref={listRef}
          tabIndex={0}
          aria-label={t('Settings content')}
          data-tab={tab}
        >
          {tab === 'masking' ? (
            <MaskingPanel.Settings />
          ) : (
            <fieldset
              disabled={busy || saving}
              className={'rv-policy-content' + (inactive ? ' rv-policy-off' : '')}
            >
              <div className="rv-list-head">
                <h1>{tabs[tab]}</h1>
                {needsEdit && (
                  <button
                    className="rv-edit"
                    type="button"
                    onClick={toggleEditing}
                    disabled={busy || saving}
                  >
                    {editing ? t('Done') : t('Edit')}
                  </button>
                )}
                <p className="general-intro">{instructions[tab]}</p>
              </div>
              {tab === 'general' && general}
              {filterable && (
                <div className="toolbar">
                  <input
                    type="search"
                    value={query}
                    placeholder={tab === 'ships' ? t('Find a ship') : t('Find equipment')}
                    aria-label={tab === 'ships' ? t('Find a ship') : t('Find equipment')}
                    onChange={(x) => {
                      setQuery(x.target.value)
                      setPage(0)
                    }}
                  />
                  {tab === 'ships' && filterPopup()}
                  {inventory &&
                    box(t('Marked to keep'), selectedOnly, (v) => {
                      setSelectedOnly(v)
                      setPage(0)
                    })}
                  {inventory && box(t('Hide locked'), hideLocked, changeHideLocked)}
                </div>
              )}
              {(tab === 'ships' || tab === 'gear') &&
                !(tab === 'ships' ? data.ownedShips : data.ownedGear) && (
                  <p role="status" className="count">
                    {t('Inventory unavailable. Your selections haven’t changed.')}
                  </p>
                )}
              {Boolean(unavailable) && (
                <p role="status" className="count">
                  {t('Unavailable selections ({count}) are still saved.', { count: unavailable })}
                </p>
              )}
              {filterable && (
                <p className="count" aria-live="polite">
                  {t(paged.length === 1 ? '{count} result' : '{count} results', {
                    count: paged.length,
                  }) +
                    (tab === 'protection'
                      ? ' · ' +
                        t('{selected} / {total} selected', {
                          selected:
                            UI.protectedList.length - draft.protectedEquipmentExcluded.length,
                          total: UI.protectedList.length,
                        })
                      : '')}
                </p>
              )}
              {filterable && (
                <div className={tab === 'protection' ? 'protect-rows' : ''}>
                  {paged
                    .slice(activePage * pageSize, (activePage + 1) * pageSize)
                    .map((g) =>
                      tab === 'rewards' ? row(g) : tab === 'protection' ? protector(g) : ownedRow(g)
                    )}
                </div>
              )}
              {filterable && !paged.length && (
                <div className="empty-state">
                  {t('No matches') +
                    ((tab === 'ships' || tab === 'gear') &&
                    hideLocked &&
                    (tab === 'ships' ? data.ownedShips : data.ownedGear)?.some(
                      (c) => c.locked === 1
                    )
                      ? ' · ' + t('Locked items are hidden.')
                      : '')}
                </div>
              )}
              {filterable && pages > 1 && (
                <div className="rv-pagebar">
                  <button disabled={activePage === 0} onClick={() => setPage(activePage - 1)}>
                    {t('Previous')}
                  </button>
                  <span className="count">
                    {t('{page} / {pages}', { page: activePage + 1, pages })}
                  </span>
                  <button
                    disabled={activePage + 1 >= pages}
                    onClick={() => setPage(activePage + 1)}
                  >
                    {t('Next')}
                  </button>
                </div>
              )}
            </fieldset>
          )}
        </main>
        {tab !== 'masking' && (!locked || message) && (
          <div className="savebar">
            <output role="status">
              {t(message) ||
                (!inactive
                  ? t('Changes save automatically.') +
                    (tab === 'protection'
                      ? ''
                      : ' ' + t('Press Enter or click outside the field to save a number.'))
                  : '')}
            </output>
            {retry && (
              <button
                type="button"
                onClick={() => persist(draftRef.current)}
                disabled={locked || busy || saving}
              >
                {t('Retry')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
class SelectorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <section role="alert">
        <p>{t('Couldn’t display settings. Your saved settings are unchanged.')}</p>
        <button
          type="button"
          disabled={this.props.busy}
          onClick={() => this.setState({ failed: false })}
        >
          {t('Reload settings')}
        </button>
      </section>
    ) : (
      <PolicyPanel {...this.props} />
    )
  }
}
module.exports = SelectorBoundary
