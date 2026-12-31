'use strict'

const { extensionSelectorFactory } = require('views/utils/selectors')
const selectDisplay = extensionSelectorFactory('poi-plugin-request-verifier')
const type = 'poi-plugin-request-verifier/display'
const initial = Object.freeze({})

function unchanged(previous, next) {
  return Object.keys(next).every((key) => previous?.[key] === next[key])
}

// Whitelist display fields. Never carry request data, account IDs or service handles.
function reducer(state = initial, action) {
  if (action.type !== type) return state
  const {
    display,
    language,
    checked,
    canArm,
    recovering,
    supported,
    saving,
    cleaning,
    unsaved,
    generation,
    connected,
    maskingEnabled,
    maskingRevision,
    maskingStatus,
  } = action.payload
  const next = {
    display,
    language,
    checked,
    canArm,
    recovering,
    supported,
    saving,
    cleaning,
    unsaved,
    generation,
    connected,
    maskingEnabled,
    maskingRevision,
    maskingStatus,
  }
  return unchanged(state, next) ? state : next
}

function publish(store, payload) {
  if (!unchanged(selectDisplay(store.getState()), payload)) store.dispatch({ type, payload })
}
module.exports = { reducer, selectDisplay, publish }
