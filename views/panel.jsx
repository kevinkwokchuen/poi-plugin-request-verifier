const React = require('react')
const { t } = require('../locale.cjs')
const PolicyPanel = require('./policy-panel.cjs')
exports.message = (text, props = {}) => <p {...props}>{text}</p>
exports.renderPanel = function renderPanel({
  checked,
  canArm,
  canStop,
  display,
  unsaved,
  recovering,
  supported,
  editorKey,
  saving,
  cleaning,
  member,
  canSave,
  onSave,
  onToggle,
}) {
  return (
    <div className="rv-panel-root">
      <section
        className="rv-verifier-switch"
        style={{
          margin: '8px 12px',
          padding: '12px',
          border: '1px solid #52606b',
          borderRadius: 6,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div
          className="rv-verifier-label"
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 10,
            flex: '1 1 160px',
            minWidth: 0,
          }}
        >
          <strong>{t('Verifier')}</strong>
          <span
            role="status"
            style={{ fontSize: 12, color: '#b5c0ca', minWidth: 0, overflowWrap: 'anywhere' }}
          >
            {display}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-label={t('Request Verifier')}
          aria-checked={checked}
          disabled={!canArm && !canStop}
          onClick={() => {
            onToggle()
          }}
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
            opacity: canArm || canStop ? 1 : 0.6,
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
      {unsaved !== null && (
        <p role="alert">
          {t(
            'Couldn’t confirm that the {state} setting was saved. Restarting poi may restore the previous choice.',
            { state: unsaved ? t('On') : t('Off') }
          )}
        </p>
      )}
      {recovering && (
        <p role="status">
          {t(
            'Try changing one setting. Confirm that it saves before turning the verifier back on manually.'
          )}
        </p>
      )}
      {supported && (
        <PolicyPanel
          key={editorKey}
          busy={saving || cleaning || (!checked && !recovering)}
          armed={checked}
          inactive={!checked && !recovering}
          member={member}
          canSave={canSave}
          onSave={onSave}
        />
      )}
    </div>
  )
}
