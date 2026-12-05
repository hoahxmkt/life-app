// Quỹ trả nợ: dư nợ còn lại, tháng dự kiến trả xong, và việc dời khoản nạp hằng tháng khi hết nợ.
import type { Fund, Txn, WithId } from './model.ts'
import { monthOf } from './model.ts'

export interface DebtStatus {
  /** Chưa nhập dư nợ ban đầu: màn quỹ nhắc nhập. */
  needsOpening: boolean
  opening: number
  /** Đã trả: tổng các khoản chi từ quỹ này. */
  paid: number
  remaining: number
  /** Trả dư so với dư nợ ban đầu. */
  overpaid: number
  done: boolean
  /** Số lần nạp nữa thì xong, null khi quỹ không nạp cố định. */
  monthsLeft: number | null
  /** "yyyy-mm" dự kiến trả xong. */
  payoffMonth: string | null
}

const addMonths = (ym: string, n: number): string => {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

/**
 * Trả nợ = chi từ quỹ trả nợ (tiền nạp vào quỹ là tiền để dành để trả, chưa phải đã trả). Tháng này
 * đã trả rồi thì lần trả tiếp là tháng sau; chưa thì tính luôn tháng này.
 */
export function debtStatus(fund: WithId<Fund>, txns: WithId<Txn>[], today: string): DebtStatus {
  const paidTxns = txns.filter(t => t.type === 'expense' && t.fund === fund.id)
  const paid = paidTxns.reduce((s, t) => s + t.amount, 0)
  if (fund.debtOpening == null) {
    return { needsOpening: true, opening: 0, paid, remaining: 0, overpaid: 0, done: false, monthsLeft: null, payoffMonth: null }
  }
  const opening = fund.debtOpening
  const remaining = Math.max(0, opening - paid)
  const overpaid = Math.max(0, paid - opening)
  const done = remaining === 0
  const ym = monthOf(today)
  let monthsLeft: number | null = null
  let payoffMonth: string | null = null
  if (done) { monthsLeft = 0; payoffMonth = null } else if (fund.fill === 'fixed' && fund.value > 0) {
    monthsLeft = Math.ceil(remaining / fund.value)
    const paidThisMonth = paidTxns.some(t => monthOf(t.d) === ym)
    payoffMonth = addMonths(ym, monthsLeft - (paidThisMonth ? 0 : 1))
  }
  return { needsOpening: false, opening, paid, remaining, overpaid, done, monthsLeft, payoffMonth }
}

/** Quỹ nhận được khoản nạp cố định của quỹ nợ đã trả xong: quỹ cố định khác đang dùng. */
export const redirectTargets = (from: WithId<Fund>, funds: WithId<Fund>[]): WithId<Fund>[] =>
  funds.filter(f => f.id !== from.id && f.active && f.fill === 'fixed')

/**
 * Hết nợ: chuyển khoản nạp cố định của quỹ nợ sang quỹ cố định khác. Trả về phần sửa của hai quỹ;
 * quỹ nợ về 0đ/tháng nhưng vẫn giữ lịch sử.
 */
export function redirectFill(from: WithId<Fund>, to: WithId<Fund>): { from: Partial<Fund>; to: Partial<Fund> } {
  if (from.fill !== 'fixed' || to.fill !== 'fixed') throw new Error('Chỉ dời được giữa hai quỹ nạp cố định')
  return { from: { value: 0 }, to: { value: to.value + from.value } }
}

export interface DeactivateCheck {
  ok: boolean
  /** Số dư còn lại cần chuyển đi trước (hoặc cùng lúc) khi tắt. */
  balance: number
  /** Lý do không tắt được. */
  reason?: 'default'
}

/** Tắt một quỹ: quỹ mặc định thì phải chọn quỹ mặc định khác trước; còn tiền thì đề nghị chuyển số dư. */
export function deactivateCheck(fund: WithId<Fund>, balance: number): DeactivateCheck {
  if (fund.isDefault) return { ok: false, balance, reason: 'default' }
  return { ok: true, balance }
}
