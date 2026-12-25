'use strict'
// Verify Poi's projected friendly HP against the reported start of each phase
// and the damage addressed to friendly slots. Never infer repair activation.
const hp = (n) => Number.isSafeInteger(n) && n > 0
const validDamage = (x) => Number.isFinite(x) && x >= 0 && x < 100000
const same = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && b.every((v, i) => a[i] === v)
function aligned(result, rows) {
  if (
    !result ||
    !Array.isArray(result.deckShipId) ||
    !Array.isArray(result.deckHp) ||
    result.deckShipId.length !== result.deckHp.length ||
    result.deckHp.length > 14
  )
    return false
  return (
    rows.every((r, i) => (r ? result.deckShipId[i] === r.id : !hp(result.deckShipId[i]))) &&
    !result.deckShipId.slice(rows.length).some(hp)
  )
}
function phaseHp(packet, rows, split, previous) {
  if (
    !Array.isArray(previous) ||
    !Array.isArray(packet?.api_formation) ||
    packet.api_formation.length < 2
  )
    return null
  for (const suffix of split < rows.length ? ['', '_combined'] : ['']) {
    const now = packet['api_f_nowhps' + suffix],
      max = packet['api_f_maxhps' + suffix]
    const offset = suffix ? split : 0,
      size = suffix ? rows.length - split : split
    if (
      !Array.isArray(now) ||
      !Array.isArray(max) ||
      now.length !== max.length ||
      now.length > size ||
      now.some((n, j) => !rows[offset + j] && hp(n))
    )
      return null
  }
  const health = rows.map((r, i) => {
    if (!r) return null
    const other = i >= split,
      j = other ? i - split : i,
      suffix = other ? '_combined' : ''
    const start = packet['api_f_nowhps' + suffix]?.[j],
      max = packet['api_f_maxhps' + suffix]?.[j]
    return max === r.max && hp(start) && start <= max && start === previous[i] ? start : undefined
  })
  if (health.includes(undefined)) return null
  if (
    (packet.api_opening_flag === 1 && !packet.api_opening_atack) ||
    (packet.api_opening_taisen_flag === 1 && !packet.api_opening_taisen) ||
    (packet.api_stage_flag?.[2] === 1 && !packet.api_kouku) ||
    (packet.api_stage_flag2?.[2] === 1 && !packet.api_kouku2)
  )
    return null
  let valid = true,
    seen = false
  function hit(i, amount) {
    if (!Number.isInteger(i) || !validDamage(amount) || !rows[i]) {
      valid = false
      return
    }
    health[i] -= Math.floor(amount)
    if (health[i] <= 0) valid = false // sinking or modeled damage control is unresolved
  }
  function vector(values, offset, limit) {
    if (!Array.isArray(values) || !values.length || values.length > 14) {
      valid = false
      return
    }
    for (let j = 0; j < limit; j++) if (rows[offset + j]) hit(offset + j, values[j])
    if (values.some((v, i) => v > 0 && (i >= limit || !rows[offset + i]))) valid = false
  }
  function shell(stage) {
    const flags = stage.api_at_eflag,
      targets = stage.api_df_list,
      damage = stage.api_damage
    if (
      !Array.isArray(flags) ||
      !Array.isArray(targets) ||
      !Array.isArray(damage) ||
      flags.length > 256 ||
      targets.length !== flags.length ||
      damage.length !== flags.length
    ) {
      valid = false
      return
    }
    flags.forEach((enemy, i) => {
      if (enemy === 0) return
      const ids = targets[i],
        hits = damage[i]
      if (
        enemy !== 1 ||
        !Array.isArray(ids) ||
        !Array.isArray(hits) ||
        !ids.length ||
        ids.length !== hits.length ||
        ids.length > 32
      ) {
        valid = false
        return
      }
      ids.forEach((target, k) => {
        if (target === -1 && (hits[k] === -1 || hits[k] === 0)) return
        hit(target, hits[k])
      })
    })
  }
  for (const [key, v] of Object.entries(packet)) {
    if (v == null) continue
    if (/^api_(opening_taisen|hougeki[123]?|n_hougeki[12])$/.test(key)) {
      seen = true
      shell(v)
    } else if (key === 'api_opening_atack' || key === 'api_raigeki') {
      seen = true
      vector(v.api_fdam, 0, rows.length)
    } else if (['api_kouku', 'api_kouku2', 'api_injection_kouku'].includes(key)) {
      seen = true
      if (v.api_stage3) vector(v.api_stage3.api_fdam, 0, split)
      if (v.api_stage3_combined) vector(v.api_stage3_combined.api_fdam, split, rows.length - split)
      const flags =
        v.api_stage_flag ??
        (key === 'api_kouku'
          ? packet.api_stage_flag
          : key === 'api_kouku2'
          ? packet.api_stage_flag2
          : null)
      if (!v.api_stage3 && !v.api_stage3_combined && flags?.[2] !== 0) valid = false
    } else if (
      [
        'api_air_base_injection',
        'api_air_base_attack',
        'api_support_info',
        'api_n_support_info',
        'api_friendly_battle',
        'api_friendly_kouku',
      ].includes(key)
    ) {
      // Poi's simulator applies these to the enemy, land bases, or NPC
      // friendly fleet, never the player's participating ships. The actual
      // projected player HP must still match Poi's result for clearance.
      continue
    } else if (
      typeof v === 'object' &&
      (v.api_fdam || v.api_damage || v.api_stage3 || v.api_df_list)
    )
      valid = false
  }
  if (!valid || !seen) return null
  return health
}
module.exports = { phaseHp, aligned, same, hp }
