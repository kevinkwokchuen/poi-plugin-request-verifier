const React = require('react')
module.exports = function controls(locked) {
  const box = (label, checked, change, disabled = false) => (
    <label onClick={(x) => x.stopPropagation?.()}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(x) => change(x.target.checked)}
        disabled={disabled}
      />
      {' ' + label}
    </label>
  )
  const settingBox = (label, checked, change, disabled = false) =>
    box(label, checked, change, locked || disabled)
  const number = (label, value, onChange, max = 4096, min = 0, disabled = false) => (
    <label onClick={(x) => x.stopPropagation?.()}>
      {label}
      <input
        key={String(value)}
        type="number"
        min={min}
        max={max}
        defaultValue={value}
        disabled={locked || disabled}
        onBlur={(x) => {
          const raw = x.target.value,
            n = Number(raw)
          if (raw.trim() && Number.isSafeInteger(n) && n >= min && n <= max) {
            if (n !== value) return onChange(n)
          } else x.target.value = String(value)
        }}
        onKeyDown={(x) => {
          if (x.key === 'Enter') {
            x.preventDefault()
            x.currentTarget.blur()
          } else if (x.key === 'Escape') {
            x.currentTarget.value = String(value)
            x.currentTarget.blur()
          }
        }}
      />
    </label>
  )
  function option(label, desc, checked, change, control = null) {
    return (
      <div className={'option-row' + (!change ? ' option-unavailable' : '')} key={label}>
        <div className="option-copy">
          <strong>{label}</strong>
          <small>{desc}</small>
        </div>
        <div className="warning-control">
          {control}
          <label className="switch">
            <input
              type="checkbox"
              aria-label={label}
              checked={checked}
              disabled={locked || !change}
              onChange={change ? (x) => change(x.target.checked) : undefined}
            />
          </label>
        </div>
      </div>
    )
  }
  const group = (title, ...children) => (
    <section className="option-group" key={title}>
      <h2>{title}</h2>
      {children}
    </section>
  )
  return { box, settingBox, number, option, group }
}
