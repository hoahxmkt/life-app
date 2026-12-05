import { describe, expect, it } from 'vitest'
import { allocateIncome } from './allocate.ts'
import { daysLeftInMonth, filledByFund, frequentFunds, fundBalances, lastExpenseFund, perDay, spentInMonth, targetOf, unitsLeft, vaultTotals } from './balance.ts'
import { debtStatus, deactivateCheck, redirectFill, redirectTargets } from './debt.ts'
import { filterLedger, deltaIn, scopeOf, monthsOf } from './ledger.ts'
import { formatVnd, parseVnd, shortVnd, formatPct, formatDate, fold } from './money.ts'
import { readFunds, readTxns, readVaults } from './model.ts'
import { SEED_FUNDS, SEED_VAULTS } from './seed.ts'

const funds = (over = {}) => readFunds(over, SEED_FUNDS)
const salary = (id = 't1', d = '2026-12-01', amount = 24_000_000) => ({ id, d, type: 'income', amount, alloc: allocateIncome(amount, funds()).lines, at: 1 })
const exp = (id, d, amount, fund, at = 2) => ({ id, d, type: 'expense', amount, fund, at })

describe('số dư', () => {
  it('thu cộng theo phân bổ, chi trừ, chuyển dời giữa hai quỹ; tổng không đổi khi chuyển', () => {
    const txns = [salary(), exp('e1', '2026-12-02', 50_000, 'f-an'), { id: 'x1', d: '2026-12-03', type: 'transfer', amount: 200_000, fund: 'f-duphong', to: 'f-an', at: 3 }]
    const b = fundBalances(txns)
    expect(b['f-an']).toBe(3_000_000 - 50_000 + 200_000)
    expect(b['f-duphong']).toBe(1_290_000 - 200_000)
    expect(Object.values(b).reduce((s, v) => s + v, 0)).toBe(24_000_000 - 50_000)
  })
  it('quỹ âm được phép', () => {
    expect(fundBalances([exp('e1', '2026-12-02', 80_000, 'f-xang')])['f-xang']).toBe(-80_000)
  })
  it('tổng kho là tổng các quỹ của kho', () => {
    const vaults = readVaults({}, SEED_VAULTS)
    const t = vaultTotals(vaults, funds(), fundBalances([salary()]))
    expect(t['v-sinhhoat']).toBe(9_950_000)
    expect(t['v-duphong']).toBe(1_290_000 + 480_000)
    expect(t['v-morong']).toBe(960_000 + 480_000 + 480_000 + 1_440_000)
    expect(t['v-kinhdoanh']).toBe(7_000_000 + 1_920_000)
    expect(Object.values(t).reduce((s, v) => s + v, 0)).toBe(24_000_000)
  })
  it('đã chi và được nạp trong tháng', () => {
    const txns = [salary(), exp('e1', '2026-12-02', 50_000, 'f-an'), exp('e0', '2026-11-30', 70_000, 'f-an')]
    expect(spentInMonth(txns, '2026-12')).toEqual({ 'f-an': 50_000 })
    expect(filledByFund(txns, '2026-12')['f-an']).toBe(3_000_000)
  })
  it('còn tiêu được hôm nay và còn bao nhiêu bữa', () => {
    expect(daysLeftInMonth('2026-12-05')).toBe(27)
    expect(daysLeftInMonth('2026-02-28')).toBe(1)
    expect(perDay(2_700_000, '2026-12-05')).toBe(100_000)
    expect(perDay(-5, '2026-12-05')).toBe(0)
    expect(unitsLeft(1_150_000, 50_000)).toBe(23)
    expect(unitsLeft(-1, 50_000)).toBe(0)
    expect(unitsLeft(100, undefined)).toBeNull()
  })
  it('quỹ gần nhất và quỹ hay dùng', () => {
    const txns = [exp('a', '2026-12-01', 1, 'f-cafe', 5), exp('b', '2026-12-02', 1, 'f-an', 9), exp('c', '2026-12-03', 1, 'f-cafe', 7), exp('d', '2026-12-04', 1, 'f-cafe', 1)]
    expect(lastExpenseFund(txns, funds())).toBe('f-an')
    expect(lastExpenseFund(txns, funds({ 'f-an': { ...SEED_FUNDS['f-an'], active: false } }))).toBe('f-cafe')
    expect(frequentFunds(txns, '2026-12-05')).toEqual(['f-cafe', 'f-an'])
    expect(frequentFunds(txns, '2027-06-01')).toEqual([])
  })
})

describe('mục tiêu quỹ tích luỹ', () => {
  const dp = () => funds().find(f => f.id === 'f-duphong')
  it('chưa có chi tiêu: 3 tháng theo kế hoạch kho Sinh hoạt', () => {
    expect(targetOf(dp(), funds(), [], '2026-12-05', 1_290_000)).toEqual({ target: 29_850_000, pct: 4, fromHistory: false })
  })
  it('có chi tiêu thật: trung bình các tháng đã qua × 3', () => {
    const txns = [exp('a', '2026-11-10', 8_000_000, 'f-nha'), exp('b', '2026-10-10', 10_000_000, 'f-an'), exp('c', '2026-12-01', 99_000_000, 'f-an')]
    expect(targetOf(dp(), funds(), txns, '2026-12-05', 27_000_000)).toEqual({ target: 27_000_000, pct: 100, fromHistory: true })
  })
  it('mục tiêu đặt tay thắng quy tắc; không có mục tiêu thì null', () => {
    expect(targetOf({ ...dp(), target: 10_000_000 }, funds(), [], '2026-12-05', 2_500_000)?.pct).toBe(25)
    expect(targetOf(funds().find(f => f.id === 'f-dulich'), funds(), [], '2026-12-05', 1)).toBeNull()
  })
})

describe('quỹ trả nợ', () => {
  const wg = (over = {}) => ({ ...funds().find(f => f.id === 'f-wegreat'), ...over })
  it('chưa nhập dư nợ ban đầu thì nhắc nhập', () => {
    expect(debtStatus(wg(), [], '2026-12-05')).toMatchObject({ needsOpening: true, payoffMonth: null })
  })
  it('mỗi lần trả dư nợ giảm, có tháng dự kiến trả xong', () => {
    const s0 = debtStatus(wg({ debtOpening: 20_000_000 }), [], '2026-12-05')
    expect(s0).toMatchObject({ remaining: 20_000_000, monthsLeft: 3, payoffMonth: '2027-02', done: false })
    const s1 = debtStatus(wg({ debtOpening: 20_000_000 }), [exp('p1', '2026-12-05', 7_000_000, 'f-wegreat')], '2026-12-06')
    expect(s1).toMatchObject({ paid: 7_000_000, remaining: 13_000_000, monthsLeft: 2, payoffMonth: '2027-02' })
  })
  it('về 0: xong nợ, không âm, ghi lại phần trả dư', () => {
    const pays = [exp('p1', '2026-11-05', 7_000_000, 'f-wegreat'), exp('p2', '2026-12-05', 7_500_000, 'f-wegreat')]
    const s = debtStatus(wg({ debtOpening: 14_000_000 }), pays, '2026-12-06')
    expect(s).toMatchObject({ remaining: 0, done: true, overpaid: 500_000, monthsLeft: 0, payoffMonth: null })
  })
  it('hết nợ: dời 7.000.000đ/tháng sang quỹ cố định khác', () => {
    const to = funds().find(f => f.id === 'f-an')
    expect(redirectTargets(wg(), funds()).map(f => f.id)).toEqual(['f-nha', 'f-an', 'f-cafe', 'f-xang', 'f-khac', 'f-qua'])
    expect(redirectFill(wg(), to)).toEqual({ from: { value: 0 }, to: { value: 10_000_000 } })
    expect(() => redirectFill(wg(), funds().find(f => f.id === 'f-btc'))).toThrow()
  })
  it('quỹ mặc định không tắt được; quỹ còn tiền báo số dư cần chuyển', () => {
    expect(deactivateCheck(funds().find(f => f.id === 'f-duphong'), 5)).toEqual({ ok: false, balance: 5, reason: 'default' })
    expect(deactivateCheck(funds().find(f => f.id === 'f-qua'), 500_000)).toEqual({ ok: true, balance: 500_000 })
  })
})

describe('sổ giao dịch', () => {
  const txns = [salary(), exp('e1', '2026-12-02', 50_000, 'f-an'), { ...exp('e2', '2026-11-20', 45_000, 'f-cafe'), note: 'Cà phê với khách' },
    { id: 'x1', d: '2026-12-03', type: 'transfer', amount: 100_000, fund: 'f-nha', to: 'f-an', at: 3 }]
  it('lọc theo tháng, kho, quỹ', () => {
    expect(filterLedger(txns, { month: '2026-11' }, funds()).map(t => t.id)).toEqual(['e2'])
    expect(filterLedger(txns, { fund: 'f-cafe' }, funds()).map(t => t.id)).toEqual(['t1', 'e2'])
    expect(filterLedger(txns, { vault: 'v-kinhdoanh' }, funds()).map(t => t.id)).toEqual(['t1'])
  })
  it('tìm theo ghi chú không phân biệt dấu', () => {
    expect(filterLedger(txns, { q: 'ca phe' }, funds()).map(t => t.id)).toEqual(['e2'])
    expect(filterLedger(txns, { q: 'CÀ PHÊ' }, funds()).map(t => t.id)).toEqual(['e2'])
  })
  it('số tiền theo phạm vi đang lọc', () => {
    const [t1, e1, , x1] = txns
    expect(deltaIn(t1, null)).toBe(24_000_000)
    expect(deltaIn(t1, scopeOf({ fund: 'f-an' }, funds()))).toBe(3_000_000)
    expect(deltaIn(e1, null)).toBe(-50_000)
    expect(deltaIn(x1, null)).toBe(0)
    expect(deltaIn(x1, scopeOf({ vault: 'v-sinhhoat' }, funds()))).toBe(0)
    expect(deltaIn(x1, scopeOf({ fund: 'f-an' }, funds()))).toBe(100_000)
  })
  it('các tháng có giao dịch, luôn có tháng này', () => {
    expect(monthsOf(txns, '2027-01-02')).toEqual(['2027-01', '2026-12', '2026-11'])
  })
  it('đọc lại: bỏ mục đã xoá và mục hỏng, mới nhất trước', () => {
    const got = readTxns({
      a: { d: '2026-12-01', type: 'expense', amount: 10, fund: 'f-an', at: 1, _ts: 1 },
      b: { _ts: 5 },
      c: { d: '2026-12-01', type: 'expense', amount: 0, fund: 'f-an' },
      d: { d: '2026-12-01', type: 'expense', amount: 10 },
      e: { d: '2026-12-02', type: 'transfer', amount: 10.4, fund: 'f-an', to: 'f-nha', at: 2 },
    })
    expect(got.map(t => t.id)).toEqual(['e', 'a'])
    expect(got[0].amount).toBe(10)
  })
})

describe('tiền VND', () => {
  it('định dạng', () => {
    expect(formatVnd(1_250_000)).toBe('1.250.000đ')
    expect(formatVnd(-50_000)).toBe('−50.000đ')
    expect(formatVnd(330_000, { sign: true })).toBe('+330.000đ')
    expect(formatVnd(0)).toBe('0đ')
    expect(shortVnd(50_000)).toBe('50k')
    expect(shortVnd(1_250_000)).toBe('1,25tr')
    expect(formatPct(2.5)).toBe('2,5%')
    expect(formatDate('2026-12-05')).toBe('05/12/2026')
    expect(fold('Đầu tư Bitcoin')).toBe('dau tu bitcoin')
  })
  it('đọc số người dùng gõ', () => {
    expect(parseVnd('1.250.000')).toBe(1_250_000)
    expect(parseVnd('1250000đ')).toBe(1_250_000)
    expect(parseVnd('50k')).toBe(50_000)
    expect(parseVnd('1,5tr')).toBe(1_500_000)
    expect(parseVnd('abc')).toBe(0)
    expect(parseVnd('')).toBe(0)
  })
})
