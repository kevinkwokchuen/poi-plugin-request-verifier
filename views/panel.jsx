const React = require('react')
const { t } = require('../locale.cjs')
const PolicyPanel = require('./policy-panel.cjs')
const MaskingPanel = require('./masking-panel.cjs')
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
  masking,
  maskingStatus,
  onMaskSave,
  maskingRetry,
  onMaskRetry,
}) {
  const verifier = MaskingPanel.switchRow({
    title: t('Verifier'),
    label: t('Request Verifier'),
    status: display,
    checked,
    disabled: !canArm && !canStop,
    onToggle,
  })
  return (
    <div className="rv-panel-root">
      {!supported && verifier}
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
        <MaskingPanel.Workspace
          value={masking}
          status={maskingStatus}
          onSave={onMaskSave}
          canRetry={maskingRetry}
          onRetry={onMaskRetry}
        >
          <div className="rv-switches">
            {verifier}
            <MaskingPanel
              value={masking}
              status={maskingStatus}
              onSave={onMaskSave}
              canRetry={maskingRetry}
              onRetry={onMaskRetry}
            />
          </div>
          <PolicyPanel
            key={editorKey}
            busy={saving || cleaning || (!checked && !recovering)}
            armed={checked}
            inactive={!checked && !recovering}
            member={member}
            canSave={canSave}
            onSave={onSave}
          />
        </MaskingPanel.Workspace>
      )}
    </div>
  )
}
