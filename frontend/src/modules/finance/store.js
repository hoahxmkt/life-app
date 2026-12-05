// Các thao tác ghi của module Tài chính. Mọi thay đổi đi qua useStore.update (đóng dấu thời gian,
// lưu, đồng bộ); không thêm action vào store/useStore.js. Mỗi mục được sửa mang `_ts` mới để
// stampChange và mergeStampedMap (lib/sync-merge.js) giữ bản sửa sau cùng của từng mục.
import { useMemo } from 'react'
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { todayISO } from '../../lib/format.js'
import { readFunds, readTxns, readVaults, newId, toVnd } from './model.ts'
import { SEED_FUNDS, SEED_VAULTS, REF_INCOME } from './seed.ts'
import { fundBalances } from './balance.ts'
import { T } from './strings.js'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const strip = ({ id, ...rest }) => rest // eslint-disable-line no-unused-vars

/** Dữ liệu đã đọc của module, tính lại khi một trong các map đổi. */
export function useFinance() {
  const vaultsRaw = useStore(s => s.S.finVaults)
  const fundsRaw = useStore(s => s.S.finFunds)
  const txnsRaw = useStore(s => s.S.finTxns)
  const settings = useStore(s => s.S.finSettings)
  return useMemo(() => {
    const vaults = readVaults(vaultsRaw, SEED_VAULTS)
    const funds = readFunds(fundsRaw, SEED_FUNDS)
    const txns = readTxns(txnsRaw)
    return {
      vaults, funds, txns,
      fundById: new Map(funds.map(f => [f.id, f])),
      vaultById: new Map(vaults.map(v => [v.id, v])),
      balances: fundBalances(txns),
      refIncome: toVnd(settings?.refIncome) || REF_INCOME,
    }
  }, [vaultsRaw, fundsRaw, txnsRaw, settings])
}

const update = mut => useStore.getState().update(mut)
const put = (S, key, id, value) => { S[key] = { ...(isMap(S[key]) ? S[key] : {}), [id]: { ...value, _ts: Date.now() } } }
const toast = (msg, undo) => useUI.getState().toast(msg, undo ? { action: T.undo, onAction: undo } : undefined)

/** Ghi một giao dịch mới; trả về id. `quiet` thì không hiện thông báo (màn tự báo). */
export function addTxn(txn, { message, quiet } = {}) {
  const id = newId('t')
  const entry = { ...txn, d: txn.d || todayISO(), at: Date.now() }
  if (!entry.note) delete entry.note
  update(S => put(S, 'finTxns', id, entry))
  if (!quiet) toast(message || T.saved, () => removeTxn(id, { quiet: true }))
  return id
}

function rawTxn(id) {
  const v = useStore.getState().S.finTxns?.[id]
  return isMap(v) && v.d ? { ...v } : null
}

/** Sửa một giao dịch, có hoàn tác. */
export function editTxn(id, next) {
  const before = rawTxn(id)
  if (!before) return
  const { _ts, ...was } = before // eslint-disable-line no-unused-vars
  const entry = { ...was, ...next }
  for (const k of ['note', 'units', 'fund', 'to', 'alloc']) if (entry[k] == null || entry[k] === '') delete entry[k]
  update(S => put(S, 'finTxns', id, entry))
  toast(T.edited, () => update(S => put(S, 'finTxns', id, was)))
}

/** Xoá một giao dịch (để lại dấu xoá để đồng bộ), có hoàn tác. */
export function removeTxn(id, { quiet } = {}) {
  const before = rawTxn(id)
  if (!before) return
  const { _ts, ...was } = before // eslint-disable-line no-unused-vars
  update(S => { S.finTxns = { ...S.finTxns, [id]: { _ts: Date.now() } } })
  if (!quiet) toast(T.deleted, () => update(S => put(S, 'finTxns', id, was)))
}

/** Lưu một quỹ (cả bản mặc định chưa từng sửa): ghi đủ các trường đã đọc cộng phần sửa. */
export function saveFund(fund, patch = {}) {
  const next = { ...strip(fund), ...patch }
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]
  update(S => put(S, 'finFunds', fund.id, next))
}

export function addFund(fund) {
  const id = newId('f')
  update(S => put(S, 'finFunds', id, { active: true, rollover: 'keep', ...fund }))
  return id
}

/** Xoá hẳn một quỹ chưa có giao dịch nào (quỹ đã có thì chỉ tắt được). */
export function removeFund(fund, { undo = true } = {}) {
  const was = { ...strip(fund) }
  update(S => { S.finFunds = { ...(isMap(S.finFunds) ? S.finFunds : {}), [fund.id]: { _ts: Date.now() } } })
  if (undo) toast(T.fundDeleted, () => update(S => put(S, 'finFunds', fund.id, was)))
}

/** Đặt quỹ mặc định (nhận phần còn lại): bỏ cờ ở quỹ cũ, đặt ở quỹ mới, trong một lần ghi. */
export function setDefaultFund(funds, id) {
  update(S => {
    for (const f of funds) {
      if (f.id === id && !f.isDefault) put(S, 'finFunds', f.id, { ...strip(f), isDefault: true })
      else if (f.id !== id && f.isDefault) { const { isDefault, ...rest } = strip(f); put(S, 'finFunds', f.id, rest) } // eslint-disable-line no-unused-vars
    }
  })
}

/** Thứ tự nạp mới: `ids` theo thứ tự ưu tiên; chỉ ghi các quỹ đổi số. */
export function setPriorities(funds, ids) {
  update(S => {
    ids.forEach((id, i) => {
      const f = funds.find(x => x.id === id)
      if (f && f.priority !== i + 1) put(S, 'finFunds', id, { ...strip(f), priority: i + 1 })
    })
  })
}

export function saveVault(vault, patch = {}) {
  update(S => put(S, 'finVaults', vault.id, { ...strip(vault), ...patch }))
}

export function addVault(name, sort) {
  const id = newId('v')
  update(S => put(S, 'finVaults', id, { name, sort, color: '#8e8e93' }))
  return id
}

export function removeVault(vault) {
  const was = strip(vault)
  update(S => { S.finVaults = { ...(isMap(S.finVaults) ? S.finVaults : {}), [vault.id]: { _ts: Date.now() } } })
  toast(T.vaultDeleted, () => update(S => put(S, 'finVaults', vault.id, was)))
}

export function setRefIncome(v) {
  update(S => { S.finSettings = { ...(isMap(S.finSettings) ? S.finSettings : {}), refIncome: toVnd(v) } })
}
