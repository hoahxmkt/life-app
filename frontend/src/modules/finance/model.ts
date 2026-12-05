// Tài chính (life-app Giai đoạn 1): kho và quỹ. Kiểu dữ liệu và cách đọc các map đã lưu.
//
// Dữ liệu nằm trong tài liệu đồng bộ của openGym, mỗi thứ là một map `id → { ..., _ts }`
// (STAMPED_MAPS trong lib/sync-merge.js và api/sync-stamps.js): hai máy cùng ghi lúc mất mạng thì
// gộp theo id, không mất giao dịch nào. Xoá là ghi đè bằng `{ _ts }` rỗng, không xoá khoá.
//
//   S.finVaults = { '<id>': { name, color, sort, _ts } }
//   S.finFunds  = { '<id>': { vault, name, kind, fill, value, priority, ... , _ts } }
//   S.finTxns   = { '<id>': { d, type, amount, fund?, to?, units?, note?, alloc?, at, _ts } }
//   S.finSettings = { refIncome }   (khoá thường: bên sửa sau thắng)
//
// Tiền luôn là số nguyên đồng. Số dư quỹ không lưu, luôn tính lại từ giao dịch (balance.ts).
// Kho và quỹ của bảng 4.2 (seed.ts) không ghi vào tài liệu: chúng là mặc định, một quỹ chỉ được
// lưu khi người dùng sửa nó. Vì vậy hai máy mở app lần đầu không bao giờ ghi đè lẫn nhau.

export type FundKind = 'spend' | 'save' | 'debt' | 'invest'
export type FillMode = 'fixed' | 'percent'
export type TxnType = 'income' | 'expense' | 'transfer'
/** fixed / percent: theo quy tắc của quỹ; rest: phần còn lại vào quỹ mặc định. */
export type AllocMode = 'fixed' | 'percent' | 'rest'

export interface Vault {
  name: string
  color?: string
  sort: number
}

export interface TargetRule {
  /** Số tháng chi tiêu (ví dụ 3 tháng chi của kho Sinh hoạt). */
  months: number
  vault: string
}

export interface Fund {
  vault: string
  name: string
  kind: FundKind
  fill: FillMode
  /** Cố định: số đồng mỗi tháng. Phần trăm: số phần trăm (4 = 4%, nhận tới 2 chữ số lẻ). */
  value: number
  /** Thứ tự nạp, nhỏ trước. */
  priority: number
  /** Quỹ chi tiêu: tiền thừa cuối tháng giữ lại hay dồn về quỹ mặc định (dùng ở Giai đoạn 5). */
  rollover?: 'keep' | 'sweep'
  unitPrice?: number
  unitLabel?: string
  target?: number
  targetRule?: TargetRule
  /** Dư nợ ban đầu của quỹ trả nợ; chưa nhập thì không có. */
  debtOpening?: number
  isDefault?: boolean
  sort: number
  active: boolean
  note?: string
}

export interface AllocLine {
  fund: string
  mode: AllocMode
  /** Quy tắc đã dùng lúc phân bổ: số đồng (cố định) hoặc số phần trăm. Đổi cấu hình sau không đổi nó. */
  value: number
  amount: number
  /** Sửa tay cho riêng lần này. */
  manual?: boolean
}

export interface Txn {
  d: string
  type: TxnType
  amount: number
  /** Chi: quỹ bị trừ. Chuyển: quỹ nguồn. */
  fund?: string
  /** Chuyển: quỹ đích. */
  to?: string
  /** Chi nhanh theo đơn giá: số bữa, số ly... */
  units?: number
  note?: string
  /** Thu: các quỹ đã nhận. */
  alloc?: AllocLine[]
  /** Thời điểm tạo (ms). */
  at: number
}

export type WithId<T> = T & { id: string }
export type StoredMap = Record<string, unknown>

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const ISO = /^\d{4}-\d{2}-\d{2}$/
export const KINDS: FundKind[] = ['spend', 'save', 'debt', 'invest']
export const TYPES: TxnType[] = ['income', 'expense', 'transfer']

/** Một số tiền hợp lệ: số nguyên đồng (làm tròn), không âm. */
export const toVnd = (v: unknown): number => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n > 0 ? n : 0
}

export const newId = (prefix: string): string =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** Bản đã lưu đè lên bản mặc định; mục đã xoá (`{ _ts }` không có tên) bị bỏ. */
function overlay(defaults: Record<string, object>, stored: unknown): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {}
  for (const [id, v] of Object.entries(defaults)) out[id] = { ...v }
  if (isMap(stored)) for (const [id, v] of Object.entries(stored)) if (isMap(v)) out[id] = v
  return out
}

export function readVaults(stored: unknown, defaults: Record<string, Vault>): WithId<Vault>[] {
  const out: WithId<Vault>[] = []
  for (const [id, v] of Object.entries(overlay(defaults, stored))) {
    if (typeof v.name !== 'string' || !v.name) continue
    out.push({ id, name: v.name, color: typeof v.color === 'string' ? v.color : undefined, sort: Number(v.sort) || 0 })
  }
  return out.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
}

export function readFunds(stored: unknown, defaults: Record<string, Fund>): WithId<Fund>[] {
  const out: WithId<Fund>[] = []
  for (const [id, v] of Object.entries(overlay(defaults, stored))) {
    if (typeof v.name !== 'string' || !v.name || typeof v.vault !== 'string') continue
    const kind = KINDS.includes(v.kind as FundKind) ? (v.kind as FundKind) : 'spend'
    const fill: FillMode = v.fill === 'percent' ? 'percent' : 'fixed'
    const value = fill === 'percent' ? Math.max(0, Math.round(Number(v.value) * 100) / 100 || 0) : toVnd(v.value)
    const f: WithId<Fund> = {
      id, vault: v.vault, name: v.name, kind, fill, value,
      priority: Number(v.priority) || 0, sort: Number(v.sort) || 0, active: v.active !== false,
    }
    if (v.rollover === 'sweep' || v.rollover === 'keep') f.rollover = v.rollover
    if (toVnd(v.unitPrice)) { f.unitPrice = toVnd(v.unitPrice); f.unitLabel = typeof v.unitLabel === 'string' ? v.unitLabel : '' }
    if (toVnd(v.target)) f.target = toVnd(v.target)
    if (isMap(v.targetRule) && Number(v.targetRule.months) > 0 && typeof v.targetRule.vault === 'string') {
      f.targetRule = { months: Number(v.targetRule.months), vault: v.targetRule.vault }
    }
    if (v.debtOpening != null && Number.isFinite(Number(v.debtOpening)) && Number(v.debtOpening) >= 0) f.debtOpening = Math.round(Number(v.debtOpening))
    if (v.isDefault === true) f.isDefault = true
    if (typeof v.note === 'string' && v.note) f.note = v.note
    out.push(f)
  }
  return out.sort((a, b) => a.sort - b.sort || a.priority - b.priority)
}

function readAlloc(v: unknown): AllocLine[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: AllocLine[] = []
  for (const l of v) {
    if (!isMap(l) || typeof l.fund !== 'string') continue
    const amount = Math.round(Number(l.amount))
    if (!Number.isFinite(amount)) continue
    const mode: AllocMode = l.mode === 'percent' || l.mode === 'rest' ? l.mode : 'fixed'
    const line: AllocLine = { fund: l.fund, mode, value: Number(l.value) || 0, amount }
    if (l.manual === true) line.manual = true
    out.push(line)
  }
  return out
}

/** Một giao dịch đã lưu đọc lại, hoặc null nếu đã xoá hay hỏng. */
export function readTxn(id: string, v: unknown): WithId<Txn> | null {
  if (!isMap(v) || !ISO.test(String(v.d || '')) || !TYPES.includes(v.type as TxnType)) return null
  const amount = toVnd(v.amount)
  if (!amount) return null
  const t: WithId<Txn> = { id, d: String(v.d), type: v.type as TxnType, amount, at: Number(v.at) || Number(v._ts) || 0 }
  if (typeof v.fund === 'string') t.fund = v.fund
  if (typeof v.to === 'string') t.to = v.to
  if (Number(v.units) > 0) t.units = Number(v.units)
  if (typeof v.note === 'string' && v.note.trim()) t.note = v.note.trim()
  const alloc = readAlloc(v.alloc)
  if (alloc) t.alloc = alloc
  if (t.type === 'expense' && !t.fund) return null
  if (t.type === 'transfer' && (!t.fund || !t.to)) return null
  return t
}

/** Mọi giao dịch còn sống, mới nhất trước (ngày, rồi lúc tạo). */
export function readTxns(stored: unknown): WithId<Txn>[] {
  const out: WithId<Txn>[] = []
  if (isMap(stored)) for (const [id, v] of Object.entries(stored)) { const t = readTxn(id, v); if (t) out.push(t) }
  return out.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.at - a.at))
}

export const monthOf = (iso: string): string => iso.slice(0, 7)
