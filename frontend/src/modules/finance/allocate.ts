// Tự phân bổ một khoản thu vào các quỹ (đặc tả 4.3). Hàm thuần, tiền là số nguyên đồng.
//
//   1. Quỹ cố định theo thứ tự ưu tiên. Mỗi tháng chỉ nạp đủ một lần: khoản thu thứ hai trong
//      tháng chỉ nạp phần còn thiếu (`filled`, tính từ các lần phân bổ trước của tháng đó).
//   2. Quỹ phần trăm, tính trên toàn bộ khoản thu, làm tròn xuống tới đồng.
//   3. Phần còn lại (kể cả phần lẻ do làm tròn) vào quỹ mặc định (Dự phòng).
//   4. Thu không đủ cho bước 1 và 2: nạp theo thứ tự tới khi hết tiền, liệt kê quỹ bị thiếu.
//
// Tổng các dòng luôn bằng khoản thu. Mỗi dòng lưu quy tắc đã dùng (mode, value), nên đổi cấu hình
// sau này không đổi quá khứ.
import type { AllocLine, Fund, Txn, WithId } from './model.ts'
import { monthOf } from './model.ts'

export interface Shortfall {
  fund: string
  want: number
  got: number
  short: number
}

export interface Allocation {
  total: number
  lines: AllocLine[]
  shortfalls: Shortfall[]
  /** Quỹ nhận phần còn lại, null khi không có quỹ nào đang dùng. */
  defaultFund: string | null
  /** Phần còn lại sau bước 1 và 2 (đã nằm trong `lines` nếu có quỹ mặc định). */
  rest: number
}

const byPriority = <T extends Fund>(a: T, b: T): number => a.priority - b.priority || a.sort - b.sort

/** Quỹ nhận phần còn lại: quỹ đánh dấu mặc định đang dùng, không có thì quỹ tích luỹ đầu tiên, rồi quỹ đầu tiên. */
export function pickDefault(funds: WithId<Fund>[]): string | null {
  const live = funds.filter(f => f.active).sort(byPriority)
  return (live.find(f => f.isDefault) || live.find(f => f.kind === 'save') || live[0])?.id ?? null
}

/** Số phần trăm của một khoản, làm tròn xuống tới đồng (tính bằng số nguyên để không lệch dấu phẩy động). */
export const percentOf = (amount: number, pct: number): number => Math.floor((amount * Math.round(pct * 100)) / 10000)

/**
 * Quỹ cố định đã nạp bao nhiêu trong tháng `ym`, theo các khoản thu đã ghi (bỏ `exceptId`: khoản
 * đang sửa). Chỉ tính dòng `fixed`: đó là tiền nạp theo quy tắc cố định của quỹ.
 */
export function filledInMonth(txns: WithId<Txn>[], ym: string, exceptId?: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const t of txns) {
    if (t.type !== 'income' || t.id === exceptId || monthOf(t.d) !== ym || !t.alloc) continue
    for (const l of t.alloc) if (l.mode === 'fixed') out[l.fund] = (out[l.fund] || 0) + l.amount
  }
  return out
}

export function allocateIncome(amount: number, funds: WithId<Fund>[], filled: Record<string, number> = {}): Allocation {
  const total = Math.max(0, Math.round(amount))
  const live = funds.filter(f => f.active).sort(byPriority)
  const lines: AllocLine[] = []
  const shortfalls: Shortfall[] = []
  let left = total
  const give = (f: WithId<Fund>, mode: 'fixed' | 'percent', want: number) => {
    if (want <= 0) return
    const got = Math.min(want, left)
    left -= got
    if (got > 0) lines.push({ fund: f.id, mode, value: f.value, amount: got })
    if (got < want) shortfalls.push({ fund: f.id, want, got, short: want - got })
  }
  for (const f of live) if (f.fill === 'fixed') give(f, 'fixed', f.value - (filled[f.id] || 0))
  for (const f of live) if (f.fill === 'percent') give(f, 'percent', percentOf(total, f.value))
  const def = pickDefault(funds)
  const rest = left
  if (rest > 0 && def) lines.push({ fund: def, mode: 'rest', value: 0, amount: rest })
  return { total, lines, shortfalls, defaultFund: def, rest }
}

/** Tổng theo quỹ của một lần phân bổ (quỹ mặc định có thể có hai dòng: phần trăm và phần còn lại). */
export function perFund(lines: AllocLine[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const l of lines) out[l.fund] = (out[l.fund] || 0) + l.amount
  return out
}

export interface ManualResult {
  lines: AllocLine[]
  ok: boolean
  /** Số tiền sửa tay vượt khoản thu bao nhiêu (khi !ok). */
  over: number
}

/**
 * Bản xem trước sửa tay cho riêng lần này: `edits` là số tiền mới theo quỹ. Quỹ mặc định không sửa
 * trực tiếp, nó nhận phần còn lại để tổng vẫn bằng khoản thu. Sửa vượt khoản thu thì !ok.
 */
export function withManual(auto: Allocation, funds: WithId<Fund>[], edits: Record<string, number>): ManualResult {
  const def = auto.defaultFund
  const byId = new Map(funds.map(f => [f.id, f]))
  const lines: AllocLine[] = []
  const done = new Set<string>()
  for (const l of auto.lines) {
    if (l.fund === def) continue
    if (l.fund in edits) {
      if (done.has(l.fund)) continue
      done.add(l.fund)
      const amount = Math.max(0, Math.round(edits[l.fund] || 0))
      if (amount > 0) lines.push({ ...l, amount, manual: true })
    } else lines.push({ ...l })
  }
  // Quỹ không có dòng tự động mà được sửa tay (vd. quỹ bị thiếu tiền, hay đã nạp đủ tháng này).
  for (const [id, v] of Object.entries(edits)) {
    if (id === def || done.has(id) || auto.lines.some(l => l.fund === id)) continue
    const f = byId.get(id)
    const amount = Math.max(0, Math.round(v))
    if (!f || amount <= 0) continue
    lines.push({ fund: id, mode: f.fill, value: f.value, amount, manual: true })
  }
  const used = lines.reduce((s, l) => s + l.amount, 0)
  const forDefault = auto.total - used
  if (forDefault < 0 || !def) return { lines, ok: forDefault === 0, over: Math.max(0, -forDefault) }
  const pctLine = auto.lines.find(l => l.fund === def && l.mode === 'percent')
  const pct = pctLine ? Math.min(pctLine.amount, forDefault) : 0
  if (pctLine && pct > 0) lines.push({ ...pctLine, amount: pct, ...(pct !== pctLine.amount ? { manual: true } : {}) })
  if (forDefault - pct > 0) lines.push({ fund: def, mode: 'rest', value: 0, amount: forDefault - pct })
  return { lines, ok: true, over: 0 }
}

export interface PlanCheck {
  income: number
  fixed: number
  percent: number
  percentAmount: number
  /** Kế hoạch dùng hết bao nhiêu (cố định + phần trăm). */
  used: number
  /** Dư (dương, vào quỹ mặc định) hoặc thiếu (âm). */
  diff: number
}

/** Dòng kiểm tra cấu hình: "với thu nhập X, kế hoạch dùng hết Y, dư hoặc thiếu Z". */
export function planCheck(income: number, funds: WithId<Fund>[]): PlanCheck {
  const live = funds.filter(f => f.active)
  const fixed = live.filter(f => f.fill === 'fixed').reduce((s, f) => s + f.value, 0)
  const percent = Math.round(live.filter(f => f.fill === 'percent').reduce((s, f) => s + f.value, 0) * 100) / 100
  const percentAmount = live.filter(f => f.fill === 'percent').reduce((s, f) => s + percentOf(income, f.value), 0)
  const used = fixed + percentAmount
  return { income, fixed, percent, percentAmount, used, diff: income - used }
}
