// Số dư quỹ, kho và các con số hiển thị, tính lại từ giao dịch mỗi lần (không lưu số dư).
import type { Fund, Txn, Vault, WithId } from './model.ts'
import { monthOf } from './model.ts'

/** Số dư từng quỹ: thu cộng theo dòng phân bổ, chi trừ, chuyển trừ quỹ nguồn cộng quỹ đích. */
export function fundBalances(txns: WithId<Txn>[], upTo?: string): Record<string, number> {
  const out: Record<string, number> = {}
  const add = (id: string | undefined, v: number) => { if (id) out[id] = (out[id] || 0) + v }
  for (const t of txns) {
    if (upTo && t.d > upTo) continue
    if (t.type === 'income') for (const l of t.alloc || []) add(l.fund, l.amount)
    else if (t.type === 'expense') add(t.fund, -t.amount)
    else { add(t.fund, -t.amount); add(t.to, t.amount) }
  }
  return out
}

/** Tổng của mỗi kho = tổng số dư các quỹ trong kho (kể cả quỹ đã tắt còn tiền). */
export function vaultTotals(vaults: WithId<Vault>[], funds: WithId<Fund>[], bal: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const v of vaults) out[v.id] = 0
  for (const f of funds) out[f.vault] = (out[f.vault] || 0) + (bal[f.id] || 0)
  return out
}

/** Đã chi trong tháng `ym` theo quỹ (chỉ giao dịch chi, không tính chuyển quỹ). */
export function spentInMonth(txns: WithId<Txn>[], ym: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const t of txns) if (t.type === 'expense' && t.fund && monthOf(t.d) === ym) out[t.fund] = (out[t.fund] || 0) + t.amount
  return out
}

/** Được nạp trong tháng `ym` theo quỹ (từ các khoản thu). */
export function filledByFund(txns: WithId<Txn>[], ym: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const t of txns) if (t.type === 'income' && monthOf(t.d) === ym) for (const l of t.alloc || []) out[l.fund] = (out[l.fund] || 0) + l.amount
  return out
}

/** Số ngày còn lại trong tháng, tính cả hôm nay. */
export function daysLeftInMonth(today: string): number {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), d = Number(today.slice(8, 10))
  const last = new Date(y, m, 0).getDate()
  return Math.max(1, last - d + 1)
}

/** Còn tiêu được hôm nay: số dư chia đều cho số ngày còn lại của tháng, làm tròn xuống. */
export function perDay(balance: number, today: string): number {
  return balance > 0 ? Math.floor(balance / daysLeftInMonth(today)) : 0
}

/** Còn bao nhiêu đơn vị (bữa, ly) với số dư hiện có. */
export function unitsLeft(balance: number, unitPrice?: number): number | null {
  if (!unitPrice || unitPrice <= 0) return null
  return balance > 0 ? Math.floor(balance / unitPrice) : 0
}

/** Quỹ của khoản chi ghi gần nhất (mặc định cho lần ghi chi tiếp). */
export function lastExpenseFund(txns: WithId<Txn>[], funds: WithId<Fund>[]): string | null {
  const live = new Set(funds.filter(f => f.active).map(f => f.id))
  let best: WithId<Txn> | null = null
  for (const t of txns) if (t.type === 'expense' && t.fund && live.has(t.fund) && (!best || t.at > best.at)) best = t
  return best?.fund ?? null
}

/** Quỹ hay dùng: số lần chi trong `days` ngày tính tới `today`, nhiều trước. */
export function frequentFunds(txns: WithId<Txn>[], today: string, days = 60): string[] {
  const from = new Date(today + 'T12:00:00')
  from.setDate(from.getDate() - days)
  const since = from.toISOString().slice(0, 10)
  const count = new Map<string, number>()
  for (const t of txns) if (t.type === 'expense' && t.fund && t.d >= since && t.d <= today) count.set(t.fund, (count.get(t.fund) || 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

/** Tháng trước của "yyyy-mm". */
export function prevMonth(ym: string, n = 1): string {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 - n, 1)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

export interface TargetStatus {
  target: number
  pct: number
  /** Mục tiêu tính từ chi tiêu thật (true) hay lấy từ kế hoạch vì chưa có tháng nào đủ (false). */
  fromHistory: boolean
}

/**
 * Mục tiêu của quỹ tích luỹ: số đặt tay, hoặc theo quy tắc "N tháng chi của kho X": trung bình chi
 * thật của kho đó trong (tối đa) 3 tháng đã qua có ghi chép; chưa có tháng nào thì dùng kế hoạch
 * (tổng nạp cố định của các quỹ chi tiêu trong kho).
 */
export function targetOf(fund: WithId<Fund>, funds: WithId<Fund>[], txns: WithId<Txn>[], today: string, balance: number): TargetStatus | null {
  let target = fund.target || 0
  let fromHistory = false
  if (!target && fund.targetRule) {
    const inVault = new Set(funds.filter(f => f.vault === fund.targetRule?.vault).map(f => f.id))
    const ym = monthOf(today)
    const months: number[] = []
    for (let i = 1; i <= 3; i++) {
      const m = prevMonth(ym, i)
      const spent = txns.filter(t => t.type === 'expense' && t.fund && inVault.has(t.fund) && monthOf(t.d) === m).reduce((s, t) => s + t.amount, 0)
      if (spent > 0) months.push(spent)
    }
    const monthly = months.length
      ? Math.round(months.reduce((s, v) => s + v, 0) / months.length)
      : funds.filter(f => inVault.has(f.id) && f.active && f.kind === 'spend' && f.fill === 'fixed').reduce((s, f) => s + f.value, 0)
    fromHistory = months.length > 0
    target = monthly * fund.targetRule.months
  }
  if (!target) return null
  return { target, pct: Math.max(0, Math.min(100, Math.floor((balance / target) * 100))), fromHistory }
}
