// Giao dịch ghi lúc mất mạng trên hai máy không mất khi đồng bộ: finVaults, finFunds, finTxns là
// STAMPED_MAPS ở cả app (lib/sync-merge.js) lẫn server (api/sync-stamps.js).
import { describe, expect, it } from 'vitest'
import { mergeStates, stampChange, STAMPED_MAPS } from '../../lib/sync-merge.js'
import * as API from '../../../../api/sync-stamps.js'
import { readFunds, readTxns } from './model.ts'
import { SEED_FUNDS } from './seed.ts'
import { fundBalances } from './balance.ts'

const KEYS = ['finVaults', 'finFunds', 'finTxns']
const clone = v => JSON.parse(JSON.stringify(v))
/** Một thay đổi như useStore.update làm: sửa bản nháp rồi đóng dấu. */
const change = (prev, mut, wall) => { const next = clone(prev); mut(next); next._ts = stampChange(prev, next, wall); return next }

describe('đồng bộ module Tài chính', () => {
  it('ba khoá là map có dấu thời gian ở cả hai phía', () => {
    for (const k of KEYS) {
      expect(STAMPED_MAPS).toContain(k)
      expect(API.STAMPED_MAPS).toContain(k)
    }
  })

  const base = { _ts: 1000, unit: 'kg', workouts: [], routines: [] }
  const exp = (fund, amount, at) => ({ d: '2026-12-05', type: 'expense', amount, fund, at, _ts: at })

  it('hai máy cùng ghi chi lúc mất mạng: giữ cả hai khoản', () => {
    const phone = change(base, S => { S.finTxns = { a: exp('f-an', 50_000, 2000) } }, 2000)
    const laptop = change(base, S => { S.finTxns = { b: exp('f-cafe', 45_000, 2100) } }, 2100)
    for (const m of [mergeStates(phone, laptop), mergeStates(laptop, phone)]) {
      expect(readTxns(m.finTxns).map(t => t.id).sort()).toEqual(['a', 'b'])
      expect(fundBalances(readTxns(m.finTxns))).toEqual({ 'f-an': -50_000, 'f-cafe': -45_000 })
    }
  })

  it('xoá trên một máy vẫn xoá sau khi gộp với bản cũ của máy kia', () => {
    const both = change(base, S => { S.finTxns = { a: exp('f-an', 50_000, 2000) } }, 2000)
    const deleted = change(both, S => { S.finTxns = { a: { _ts: 3000 } } }, 3000)
    const other = change(both, S => { S.finTxns = { ...S.finTxns, c: exp('f-xang', 80_000, 2500) } }, 2500)
    const m = mergeStates(other, deleted)
    expect(readTxns(m.finTxns).map(t => t.id)).toEqual(['c'])
    expect(m.finTxns.a).toEqual({ _ts: expect.any(Number) })
  })

  it('sửa cùng một quỹ trên hai máy: bản sửa sau thắng, quỹ khác giữ nguyên', () => {
    const a = change(base, S => { S.finFunds = { 'f-khac': { ...SEED_FUNDS['f-khac'], value: 1_000_000, _ts: 2000 } } }, 2000)
    const b = change(base, S => { S.finFunds = { 'f-khac': { ...SEED_FUNDS['f-khac'], value: 700_000, _ts: 2200 }, 'f-qua': { ...SEED_FUNDS['f-qua'], active: false, _ts: 2200 } } }, 2200)
    const funds = readFunds(mergeStates(a, b).finFunds, SEED_FUNDS)
    expect(funds.find(f => f.id === 'f-khac').value).toBe(700_000)
    expect(funds.find(f => f.id === 'f-qua').active).toBe(false)
    expect(funds).toHaveLength(14)
  })
})
