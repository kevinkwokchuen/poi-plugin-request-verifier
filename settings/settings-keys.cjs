'use strict'
// Old names are read-only compatibility aliases. Never delete saved settings.
const namespace = 'plugin.poi-plugin-request-verifier.'
const previous = 'plugin.rv-axios06.'
const previousActivePolicy = namespace + 'playerPolicyV10'
const previousV11Policy = namespace + 'playerPolicyV11'
const previousV12Policy = namespace + 'playerPolicyV12'
const policyKey = namespace + 'playerPolicyV13'
const enabledKey = namespace + 'enabledV1'
const hideLockedKey = namespace + 'hideLocked'
const previousPolicy = (version) => previous + 'playerPolicyV' + version
const previousEnabled = previous + 'enabledV1',
  previousHideLocked = previous + 'hideLocked'
function readPreference(config, key, oldKey, fallback) {
  const current = config.get(key, undefined)
  const value = current === undefined ? config.get(oldKey, undefined) : current
  return typeof value === 'boolean' ? value : fallback
}
function migratePreference(config, key, oldKey) {
  try {
    if (config.get(key, undefined) !== undefined) return 'CURRENT'
    const value = config.get(oldKey, undefined)
    if (value === undefined) return 'NONE'
    if (typeof value !== 'boolean') return 'INVALID'
    if (config.get(key, undefined) !== undefined) return 'CURRENT'
    config.set(key, value)
    return config.get(key, null) === value ? 'MIGRATED' : 'UNCONFIRMED'
  } catch {
    return 'UNCONFIRMED'
  }
}
module.exports = Object.freeze({
  policyKey,
  previousActivePolicy,
  previousV11Policy,
  previousV12Policy,
  enabledKey,
  hideLockedKey,
  previousPolicy,
  previousEnabled,
  previousHideLocked,
  readPreference,
  migratePreference,
})
