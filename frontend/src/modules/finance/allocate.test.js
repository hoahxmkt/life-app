import { describe, expect, it } from 'vitest'
import { allocateIncome, filledInMonth, perFund, pickDefault, planCheck, withManual, percentOf } from './allocate.ts'
import { fundBalances } from './balance.ts'
import { readFunds } from './model.ts'
import { SEED_FUNDS, REF_INCOME } from './seed.ts'

const funds = () => readFunds({}, SEED_FUNDS)
const sum = lines => lines.reduce((s, l) => s + l.amount, 0)
const income = (id, d, amount, alloc) => ({ id, d, type: 'income', amount, alloc, at: 1 })

// Bảng 4.2 của đặc tả: số mỗi quỹ nhận khi thu 24.000.000đ.
const TABLE_42 = {
  'f-nha': 5_000_000, 'f-an': 3_000_000, 'f-cafe': 750_000, 'f-xang': 200_000, 'f-khac': 500_000, 'f-qua': 500_000,
  'f-duphong': 960_000 + 330_000, 'f-dulich': 480_000,
  'f-tuhanh': 960_000, 'f-phongsinh': 480_000, 'f-chodi': 480_000, 'f-hoc': 1_440_000,
  'f-wegreat': 7_000_000, 'f-btc': 1_920_000,
}

describe('ghi lương 24.000.000đ (tiêu chí xong Giai đoạn 1)', () => {
  const a = allocateIncome(REF_INCOME, funds())
  it('14 quỹ nhận đúng bảng 4.2', () => {
    expect(funds()).toHaveLength(14)
    expect(perFund(a.lines)).toEqual(TABLE_42)
  })
  it('dư 330.000đ vào Dự phòng, tổng khớp từng đồng', () => {
    expect(a.rest).toBe(330_000)
    expect(a.lines.find(l => l.mode === 'rest')).toEqual({ fund: 'f-duphong', mode: 'rest', value: 0, amount: 330_000 })
    expect(sum(a.lines)).toBe(24_000_000)
    expect(a.shortfalls).toEqual([])
  })
  it('mỗi dòng lưu quy tắc đã dùng', () => {
    expect(a.lines.find(l => l.fund === 'f-an')).toEqual({ fund: 'f-an', mode: 'fixed', value: 3_000_000, amount: 3_000_000 })
    expect(a.lines.find(l => l.fund === 'f-btc')).toEqual({ fund: 'f-btc', mode: 'percent', value: 8, amount: 1_920_000 })
  })
  it('kiểm tra cấu hình: cố định 16.950.000đ + 28% (6.720.000đ) = 23.670.000đ, dư 330.000đ', () => {
    expect(planCheck(REF_INCOME, funds())).toEqual({ income: 24_000_000, fixed: 16_950_000, percent: 28, percentAmount: 6_720_000, used: 23_670_000, diff: 330_000 })
  })
})

describe('thu không đủ cho quỹ cố định', () => {
  const a = allocateIncome(10_000_000, funds())
  it('nạp theo thứ tự ưu tiên tới khi hết tiền', () => {
    const got = perFund(a.lines)
    expect(got).toEqual({ 'f-nha': 5_000_000, 'f-an': 3_000_000, 'f-cafe': 750_000, 'f-xang': 200_000, 'f-khac': 500_000, 'f-qua': 500_000, 'f-wegreat': 50_000 })
    expect(sum(a.lines)).toBe(10_000_000)
    expect(a.rest).toBe(0)
  })
  it('liệt kê quỹ bị thiếu và thiếu bao nhiêu', () => {
    expect(a.shortfalls[0]).toEqual({ fund: 'f-wegreat', want: 7_000_000, got: 50_000, short: 6_950_000 })
    // Các quỹ phần trăm không nhận được gì: thiếu đúng phần trăm của khoản thu.
    expect(a.shortfalls.find(s => s.fund === 'f-btc')).toEqual({ fund: 'f-btc', want: 800_000, got: 0, short: 800_000 })
    expect(a.shortfalls).toHaveLength(1 + 7)
  })
  it('thu 0đ thì không nạp gì', () => {
    const z = allocateIncome(0, funds())
    expect(z.lines).toEqual([])
    expect(z.rest).toBe(0)
  })
})

describe('khoản thu thứ hai trong tháng', () => {
  const first = income('t1', '2026-12-01', 24_000_000, allocateIncome(24_000_000, funds()).lines)
  it('bỏ qua những quỹ cố định đã đủ, chỉ nạp phần trăm và phần còn lại', () => {
    const filled = filledInMonth([first], '2026-12')
    const a = allocateIncome(5_000_000, funds(), filled)
    const got = perFund(a.lines)
    for (const id of ['f-nha', 'f-an', 'f-cafe', 'f-xang', 'f-khac', 'f-qua', 'f-wegreat']) expect(got[id]).toBeUndefined()
    expect(got['f-btc']).toBe(400_000)
    // 28% = 1.400.000đ, còn 3.600.000đ vào Dự phòng (cùng 4% của nó).
    expect(got['f-duphong']).toBe(200_000 + 3_600_000)
    expect(sum(a.lines)).toBe(5_000_000)
  })
  it('nạp nốt phần còn thiếu của quỹ cố định lần trước chưa đủ', () => {
    const half = income('t1', '2026-12-01', 10_000_000, allocateIncome(10_000_000, funds()).lines)
    const a = allocateIncome(14_000_000, funds(), filledInMonth([half], '2026-12'))
    expect(perFund(a.lines)['f-wegreat']).toBe(6_950_000)
    expect(perFund(a.lines)['f-nha']).toBeUndefined()
    expect(sum(a.lines)).toBe(14_000_000)
  })
  it('khoản thu của tháng khác không tính', () => {
    expect(filledInMonth([first], '2027-01')).toEqual({})
  })
  it('khoản đang sửa không tính vào phần đã nạp', () => {
    expect(filledInMonth([first], '2026-12', 't1')).toEqual({})
  })
})

describe('thu chia không hết', () => {
  it('phần lẻ do làm tròn dồn vào quỹ mặc định, tổng vẫn khớp', () => {
    for (const amount of [24_000_001, 23_999_999, 17_123_457, 16_950_001, 33_333_333]) {
      const a = allocateIncome(amount, funds())
      expect(sum(a.lines)).toBe(amount)
      for (const l of a.lines) expect(Number.isInteger(l.amount)).toBe(true)
    }
    const a = allocateIncome(33_333_333, funds())
    // 4% của 33.333.333 = 1.333.333,32 → 1.333.333đ; phần lẻ của 7 quỹ phần trăm nằm trong phần còn lại.
    expect(a.lines.find(l => l.fund === 'f-duphong' && l.mode === 'percent').amount).toBe(1_333_333)
    expect(a.rest).toBe(33_333_333 - 16_950_000 - [1_333_333, 666_666, 1_333_333, 666_666, 666_666, 1_999_999, 2_666_666].reduce((s, v) => s + v, 0))
  })
  it('phần trăm lẻ (2,5%) tính bằng số nguyên', () => {
    expect(percentOf(1_000_001, 2.5)).toBe(25_000)
    expect(percentOf(24_000_000, 0.07)).toBe(16_800)
  })
})

describe('đổi cấu hình giữa tháng', () => {
  it('không đổi quá khứ; khoản thu sau nạp theo cấu hình mới', () => {
    const before = funds()
    const t1 = income('t1', '2026-12-01', 24_000_000, allocateIncome(24_000_000, before).lines)
    const after = readFunds({ 'f-an': { ...SEED_FUNDS['f-an'], value: 3_500_000 }, 'f-btc': { ...SEED_FUNDS['f-btc'], value: 10 } }, SEED_FUNDS)
    // Dòng đã lưu giữ quy tắc cũ.
    expect(t1.alloc.find(l => l.fund === 'f-an')).toMatchObject({ value: 3_000_000, amount: 3_000_000 })
    expect(fundBalances([t1])['f-an']).toBe(3_000_000)
    const a = allocateIncome(2_000_000, after, filledInMonth([t1], '2026-12'))
    expect(perFund(a.lines)['f-an']).toBe(500_000)
    expect(a.lines.find(l => l.fund === 'f-btc')).toEqual({ fund: 'f-btc', mode: 'percent', value: 10, amount: 200_000 })
    expect(sum(a.lines)).toBe(2_000_000)
  })
  it('hạ mức cố định xuống dưới số đã nạp thì không nạp thêm', () => {
    const t1 = income('t1', '2026-12-01', 24_000_000, allocateIncome(24_000_000, funds()).lines)
    const after = readFunds({ 'f-nha': { ...SEED_FUNDS['f-nha'], value: 4_000_000 } }, SEED_FUNDS)
    const a = allocateIncome(1_000_000, after, filledInMonth([t1], '2026-12'))
    expect(perFund(a.lines)['f-nha']).toBeUndefined()
  })
})

describe('xoá khoản thu đã phân bổ', () => {
  it('số dư các quỹ trở lại như trước, và khoản thu sau nạp lại quỹ cố định', () => {
    const t1 = income('t1', '2026-12-01', 24_000_000, allocateIncome(24_000_000, funds()).lines)
    const spend = { id: 'e1', d: '2026-12-02', type: 'expense', amount: 50_000, fund: 'f-an', at: 2 }
    expect(fundBalances([t1, spend])['f-an']).toBe(2_950_000)
    const rest = [spend]
    expect(fundBalances(rest)['f-an']).toBe(-50_000)
    expect(fundBalances(rest)['f-nha']).toBeUndefined()
    const again = allocateIncome(24_000_000, funds(), filledInMonth(rest, '2026-12'))
    expect(perFund(again.lines)['f-nha']).toBe(5_000_000)
  })
})

describe('quỹ bị tắt khi còn số dư', () => {
  it('không nhận phân bổ nữa nhưng số dư vẫn còn, tổng vẫn khớp', () => {
    const t1 = income('t1', '2026-12-01', 24_000_000, allocateIncome(24_000_000, funds()).lines)
    const off = readFunds({ 'f-qua': { ...SEED_FUNDS['f-qua'], active: false } }, SEED_FUNDS)
    const a = allocateIncome(24_000_000, off, {})
    expect(perFund(a.lines)['f-qua']).toBeUndefined()
    // 500.000đ của quỹ tắt rơi vào phần còn lại.
    expect(a.rest).toBe(830_000)
    expect(sum(a.lines)).toBe(24_000_000)
    expect(fundBalances([t1])['f-qua']).toBe(500_000)
  })
  it('tắt quỹ mặc định thì phần còn lại vào quỹ tích luỹ kế tiếp', () => {
    const off = readFunds({ 'f-duphong': { ...SEED_FUNDS['f-duphong'], active: false } }, SEED_FUNDS)
    expect(pickDefault(off)).toBe('f-dulich')
    const a = allocateIncome(24_000_000, off)
    expect(a.lines.find(l => l.mode === 'rest')).toMatchObject({ fund: 'f-dulich', amount: 330_000 + 960_000 })
    expect(sum(a.lines)).toBe(24_000_000)
  })
  it('không còn quỹ nào thì không phân bổ được', () => {
    const none = funds().map(f => ({ ...f, active: false }))
    const a = allocateIncome(1_000, none)
    expect(a.defaultFund).toBeNull()
    expect(a.lines).toEqual([])
  })
})

describe('bản xem trước sửa tay cho riêng lần đó', () => {
  const auto = allocateIncome(24_000_000, funds())
  it('giảm một quỹ thì phần đó về quỹ mặc định', () => {
    const m = withManual(auto, funds(), { 'f-an': 2_000_000 })
    expect(m.ok).toBe(true)
    expect(perFund(m.lines)['f-an']).toBe(2_000_000)
    expect(perFund(m.lines)['f-duphong']).toBe(1_290_000 + 1_000_000)
    expect(m.lines.find(l => l.fund === 'f-an')).toMatchObject({ manual: true, mode: 'fixed', value: 3_000_000 })
    expect(sum(m.lines)).toBe(24_000_000)
  })
  it('tăng quá phần còn lại thì lấy bớt từ phần trăm của quỹ mặc định', () => {
    const m = withManual(auto, funds(), { 'f-an': 3_500_000 })
    expect(m.ok).toBe(true)
    expect(perFund(m.lines)['f-duphong']).toBe(790_000)
    expect(m.lines.filter(l => l.fund === 'f-duphong')).toEqual([{ fund: 'f-duphong', mode: 'percent', value: 4, amount: 790_000, manual: true }])
    expect(sum(m.lines)).toBe(24_000_000)
  })
  it('vượt khoản thu thì không lưu được', () => {
    const m = withManual(auto, funds(), { 'f-nha': 7_000_000 })
    expect(m.ok).toBe(false)
    expect(m.over).toBe(710_000)
  })
  it('về 0 thì quỹ không nhận gì; quỹ mặc định không sửa tay được', () => {
    const m = withManual(auto, funds(), { 'f-btc': 0, 'f-duphong': 1 })
    expect(perFund(m.lines)['f-btc']).toBeUndefined()
    expect(perFund(m.lines)['f-duphong']).toBe(1_290_000 + 1_920_000)
  })
  it('nạp tay cho quỹ đã đủ tháng này', () => {
    const second = allocateIncome(5_000_000, funds(), { 'f-nha': 5_000_000, 'f-an': 3_000_000, 'f-cafe': 750_000, 'f-xang': 200_000, 'f-khac': 500_000, 'f-qua': 500_000, 'f-wegreat': 7_000_000 })
    const m = withManual(second, funds(), { 'f-an': 300_000 })
    expect(m.lines.find(l => l.fund === 'f-an')).toEqual({ fund: 'f-an', mode: 'fixed', value: 3_000_000, amount: 300_000, manual: true })
    expect(sum(m.lines)).toBe(5_000_000)
  })
})
