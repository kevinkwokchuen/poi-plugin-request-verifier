'use strict'
const React = require('react')
const { t } = require('../locale.cjs')
const controls = require('./controls.cjs')
const levelingSection = require('./leveling-section.cjs')
const Context = React.createContext(null)
function switchRow({ title, label, status, checked, disabled, onToggle, secondary }) {
  return (
    <section
      className="rv-verifier-switch"
      style={{
        margin: 0,
        padding: '5px 9px',
        border: '1px solid #52606b',
        borderRadius: 6,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        flexWrap: 'wrap',
      }}
    >
      <div
        className="rv-verifier-label"
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '1px 8px',
          flex: '1 1 140px',
          minWidth: 0,
        }}
      >
        <strong>{title}</strong>
        <span
          role="status"
          style={{ fontSize: 12, color: '#b5c0ca', minWidth: 0, overflowWrap: 'anywhere' }}
        >
          {status}
        </span>
      </div>
      {secondary}
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onToggle()}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '7px 12px',
          minWidth: 92,
          justifyContent: 'center',
          border: '1px solid #52606b',
          borderRadius: 18,
          background: checked ? '#35685e' : '#303943',
          color: '#edf2f5',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <span
          style={{
            width: 13,
            height: 13,
            borderRadius: '50%',
            background: checked ? '#9ce1cb' : '#aebbc5',
          }}
          aria-hidden={true}
        />
        {checked ? t('On') : t('Off')}
      </button>
    </section>
  )
}
function Workspace({ value, status, onSave, canRetry, onRetry, children }) {
  const [busy, setBusy] = React.useState(false),
    [savingValue, setSavingValue] = React.useState(null),
    [selected, setSelected] = React.useState(false),
    [request, setRequest] = React.useState(false),
    [error, setError] = React.useState(false)
  const [location, setLocation] = React.useState({ map: '7-1', node: 'D' })
  const pending = React.useRef(false)
  async function run(operation) {
    if (pending.current) return false
    pending.current = true
    setSavingValue(value)
    setBusy(true)
    setError(false)
    try {
      const ok = await operation()
      if (!ok) setError(true)
      return Boolean(ok)
    } catch {
      setError(true)
      return false
    } finally {
      pending.current = false
      setSavingValue(null)
      setBusy(false)
    }
  }
  function update(transform) {
    if (!value?.enabled) return false
    return run(() => onSave(transform({ leveling: value }).leveling))
  }
  function retry() {
    return canRetry ? run(onRetry) : false
  }
  async function toggle() {
    if (!value || pending.current) return
    const enabling = !value.enabled
    const ok = await run(() => onSave({ ...value, enabled: enabling }))
    if (ok) {
      setSelected(enabling)
      setRequest(enabling)
    }
  }
  // Keep the current editor mounted and read-only during host readback.
  const shown = value ?? (busy ? savingValue : null)
  return (
    <Context.Provider
      value={{
        value: shown,
        status: busy ? t('Checking saved settings…') : status,
        busy,
        error,
        canRetry,
        update,
        retry,
        toggle,
        location,
        setLocation,
        visible: shown?.enabled === true,
        selected,
        setSelected,
        request,
        consumeRequest: () => setRequest(false),
      }}
    >
      {children}
    </Context.Provider>
  )
}
function MaskingPanel() {
  const mask = React.useContext(Context)
  if (!mask) return null
  const { value, busy, error, status, canRetry, retry, toggle } = mask
  return switchRow({
    title: t('Sortie Masking'),
    label: t('Sortie Masking'),
    status: error
      ? t('Could not save Sortie Masking settings.')
      : !value
      ? t('Could not read Sortie Masking settings.')
      : status,
    checked: value?.enabled === true,
    disabled: busy || !value,
    onToggle: toggle,
    secondary: !value && canRetry && (
      <button type="button" disabled={busy} onClick={retry}>
        {t('Retry')}
      </button>
    ),
  })
}
function Settings() {
  const mask = React.useContext(Context)
  if (!mask?.value?.enabled) return null
  const { value, busy, update, location, setLocation } = mask
  const locked = busy
  const { option, group } = controls(locked)
  return (
    <>
      <p className="rv-masking-intro">
        {t('Masks game controls only. Does not intercept or send game requests.')}
      </p>
      {
        levelingSection({
          draft: { leveling: value },
          option,
          update,
          location,
          setLocation,
          locked,
          tab: 'leveling',
          group,
        }).leveling
      }
    </>
  )
}
module.exports = MaskingPanel
module.exports.Context = Context
module.exports.Workspace = Workspace
module.exports.Settings = Settings
module.exports.switchRow = switchRow
