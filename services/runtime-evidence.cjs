'use strict'
// Only bounded, observed raw facts. Never import an endpoint eligibility oracle.
// Quest claims retain request validation and passive inventory observation only.
const CLAIM = '/kcsapi/api_req_quest/clearitemget'
const QUEST = '/kcsapi/api_get_member/questlist',
  ITEMS = '/kcsapi/api_get_member/useitem',
  DETAIL = '/kcsapi/api_req_kousyou/remodel_slotlist_detail'
const paths = new Set([QUEST, ITEMS, DETAIL])
const positive = (n) => Number.isSafeInteger(n) && n > 0
const nonnegative = (n) => Number.isSafeInteger(n) && n >= 0
const num = (v) => (typeof v === 'string' && /^[1-9][0-9]{0,8}$/.test(v) ? Number(v) : null)
const plain = (x) => !!x && [Object.prototype, null].includes(Object.getPrototypeOf(x))
function selector(path, b, request) {
  if (
    !plain(b) ||
    b.api_verno !== '1' ||
    (request
      ? typeof b.api_token !== 'string' || !b.api_token.length || b.api_token.length > 4096
      : Object.hasOwn(b, 'api_token'))
  )
    return null
  const exact = (fields) =>
    Object.keys(b).every((k) => fields.includes(k) || k === 'api_token' || k === 'api_verno')
  if (
    path === QUEST &&
    exact(['api_tab_id', 'api_page_no']) &&
    typeof b.api_tab_id === 'string' &&
    /^(0|[1-9]\d{0,8})$/.test(b.api_tab_id)
  ) {
    if (!Object.hasOwn(b, 'api_page_no')) return { tab: b.api_tab_id }
    return num(b.api_page_no) ? { tab: b.api_tab_id, page: num(b.api_page_no) } : null
  }
  if (path === ITEMS && exact([])) return { stock: true }
  if (path === DETAIL && exact(['api_id', 'api_slot_id']) && num(b.api_id) && num(b.api_slot_id))
    return { recipeId: num(b.api_id), targetId: num(b.api_slot_id) }
  return null
}
function questRows(body) {
  if (
    !plain(body) ||
    !nonnegative(body.api_count) ||
    body.api_count > 4096 ||
    (Object.hasOwn(body, 'api_exec_count') &&
      (!nonnegative(body.api_exec_count) || body.api_exec_count > 64))
  )
    return null
  if (body.api_list === null) return body.api_count === 0 ? [] : null
  if (!Array.isArray(body.api_list) || body.api_list.length > 512) return null
  const rows = body.api_list
    .filter((q) => q != null && q !== -1)
    .map((q) => ({ id: q?.api_no, state: q?.api_state, invalid: q?.api_invalid_flag }))
  if (rows.length > body.api_count) return null
  if (
    rows.some(
      (q) => !positive(q.id) || ![1, 2, 3].includes(q.state) || ![0, 1].includes(q.invalid)
    ) ||
    new Set(rows.map((q) => q.id)).size !== rows.length
  )
    return null
  return rows.sort((a, b) => a.id - b.id)
}
function matchesQuest(rows, state) {
  const active = state?.info?.quests?.activeQuests
  if (!Array.isArray(rows) || !plain(active)) return false
  // Only rows on the observed tab. Stock caches other tabs, and limits active rows;
  // absence from this page never proves quest completion or ineligibility.
  return rows.every((q) => {
    const a = active[q.id]?.detail
    return q.state === 1
      ? !Object.hasOwn(active, q.id)
      : a?.api_no === q.id && a.api_state === q.state && a.api_invalid_flag === q.invalid
  })
}
function itemRows(raw) {
  if (!Array.isArray(raw) || raw.length > 512) return null
  const rows = raw.map((x) => ({ id: x?.api_id, count: x?.api_count }))
  if (
    rows.some((x) => !positive(x.id) || !nonnegative(x.count)) ||
    new Set(rows.map((x) => x.id)).size !== rows.length
  )
    return null
  return rows.sort((a, b) => a.id - b.id)
}
// Poi's incremental useitems reducer may create {api_count} for an
// absent ID. Only a full matched response can establish usable stock.
function itemCacheKind(cache) {
  if (cache == null) return 'MISSING'
  if (!plain(cache)) return 'INVALID'
  const keys = Reflect.ownKeys(cache)
  if (keys.length > 512) return 'INVALID'
  let partial = false
  for (const key of keys) {
    if (typeof key !== 'string' || !positive(Number(key)) || String(Number(key)) !== key)
      return 'INVALID'
    const row = cache[key]
    if (!plain(row) || !Object.prototype.propertyIsEnumerable.call(cache, key)) return 'INVALID'
    if (Object.hasOwn(row, 'api_id')) {
      if (!positive(row.api_id) || String(row.api_id) !== key) return 'INVALID'
    } else {
      if (
        Reflect.ownKeys(row).length !== 1 ||
        !Object.hasOwn(row, 'api_count') ||
        !Number.isSafeInteger(row.api_count)
      )
        return 'INVALID'
      partial = true
    }
  }
  return partial ? 'PARTIAL' : 'INDEXED'
}
function stockItemRows(state) {
  const a = state?.info?.useitems
  if (itemCacheKind(a) !== 'INDEXED') return null
  return itemRows(Object.values(a))
}
const detailKeys = [
  'api_req_buildkit',
  'api_req_remodelkit',
  'api_certain_buildkit',
  'api_certain_remodelkit',
  'api_req_slot_id',
  'api_req_slot_num',
  'api_req_slot_id2',
  'api_req_slot_num2',
  'api_change_flag',
  'api_req_useitem_id',
  'api_req_useitem_num',
  'api_req_useitem_id2',
  'api_req_useitem_num2',
]
function detailPayload(body) {
  if (!plain(body) || Reflect.ownKeys(body).some((k) => !detailKeys.includes(k))) return null
  const out = {}
  for (const k of detailKeys)
    if (Object.hasOwn(body, k)) {
      if (!nonnegative(body[k])) return null
      out[k] = body[k]
    }
  // Field-pair observation only. Missing second demand/cost/choice fields remain
  // missing, not zero. Does not prove the recipe, assignment or eligibility.
  for (const stem of ['slot', 'useitem'])
    for (const suffix of ['', '2']) {
      const id = 'api_req_' + stem + '_id' + suffix,
        num = 'api_req_' + stem + '_num' + suffix
      if (!Object.hasOwn(out, id) && !Object.hasOwn(out, num) && !(stem === 'slot' && !suffix))
        continue
      if (!nonnegative(out[id]) || !nonnegative(out[num]) || (out[id] === 0) !== (out[num] === 0))
        return null
    }
  return out
}
module.exports = Object.freeze({
  CLAIM,
  QUEST,
  ITEMS,
  DETAIL,
  paths,
  selector,
  questRows,
  matchesQuest,
  itemRows,
  itemCacheKind,
  stockItemRows,
  detailPayload,
})
