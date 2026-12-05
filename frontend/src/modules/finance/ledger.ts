// Sổ giao dịch: lọc theo kho, quỹ, tháng và tìm theo ghi chú (không phân biệt dấu).
import type { Fund, Txn, WithId } from './model.ts'
import { monthOf } from './model.ts'
import { fold } from './money.ts'

export interface LedgerFilter {
  month?: string
  vault?: string
  fund?: string
  q?: string
}

/** Các quỹ một giao dịch chạm tới. */
export function fundsOfTxn(t: Txn): string[] {
  if (t.type === 'income') return (t.alloc || []).map(l => l.fund)
  return [t.fund, t.to].filter((x): x is string => !!x)
}

/**
 * Số tiền giao dịch làm thay đổi phạm vi đang lọc (một quỹ hoặc một kho): thu chỉ tính phần vào
 * phạm vi đó, chuyển nội bộ trong cùng kho là 0. Không lọc theo quỹ/kho thì: thu +, chi −, chuyển 0.
 */
export function deltaIn(t: Txn, inScope: ((fund: string) => boolean) | null): number {
  if (t.type === 'income') return inScope ? (t.alloc || []).filter(l => inScope(l.fund)).reduce((s, l) => s + l.amount, 0) : t.amount
  if (t.type === 'expense') return !inScope || (t.fund && inScope(t.fund)) ? -t.amount : 0
  if (!inScope) return 0
  return (t.to && inScope(t.to) ? t.amount : 0) - (t.fund && inScope(t.fund) ? t.amount : 0)
}

export function scopeOf(f: LedgerFilter, funds: WithId<Fund>[]): ((fund: string) => boolean) | null {
  if (f.fund) return id => id === f.fund
  if (f.vault) {
    const ids = new Set(funds.filter(x => x.vault === f.vault).map(x => x.id))
    return id => ids.has(id)
  }
  return null
}

export function filterLedger(txns: WithId<Txn>[], f: LedgerFilter, funds: WithId<Fund>[]): WithId<Txn>[] {
  const scope = scopeOf(f, funds)
  const q = f.q ? fold(f.q.trim()) : ''
  const name = new Map(funds.map(x => [x.id, fold(x.name)]))
  return txns.filter(t => {
    if (f.month && monthOf(t.d) !== f.month) return false
    if (scope && !fundsOfTxn(t).some(scope)) return false
    if (q) {
      const hay = fold(t.note || '') + ' ' + fundsOfTxn(t).map(id => name.get(id) || '').join(' ')
      if (!hay.includes(q)) return false
    }
    return true
  })
}

/** Các tháng có giao dịch, mới nhất trước, luôn có tháng hiện tại. */
export function monthsOf(txns: WithId<Txn>[], today: string): string[] {
  const set = new Set(txns.map(t => monthOf(t.d)))
  set.add(monthOf(today))
  return [...set].sort().reverse()
}
