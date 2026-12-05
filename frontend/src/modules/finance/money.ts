// Định dạng và đọc số tiền VND. Tiền là số nguyên đồng.

const group = (n: number): string => String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** 1250000 → "1.250.000đ", -50000 → "−50.000đ". */
export function formatVnd(n: number, { sign = false }: { sign?: boolean } = {}): string {
  const v = Math.round(Number(n) || 0)
  const pre = v < 0 ? '−' : sign && v > 0 ? '+' : ''
  return pre + group(v) + 'đ'
}

/** 1250000 → "1,25tr", 750000 → "750k": cho chỗ chật (nút chi nhanh). */
export function shortVnd(n: number): string {
  const v = Math.round(Number(n) || 0)
  const a = Math.abs(v)
  const pre = v < 0 ? '−' : ''
  if (a >= 1_000_000) return pre + String(Math.round(a / 10_000) / 100).replace('.', ',') + 'tr'
  if (a >= 1_000) return pre + String(Math.round(a / 100) / 10).replace('.', ',') + 'k'
  return pre + a + 'đ'
}

/** Đọc số tiền người dùng gõ: "1.250.000", "1250000đ", "50k", "1,5tr". Không đọc được thì 0. */
export function parseVnd(text: unknown): number {
  const s = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/đ|vnd|₫/g, '')
  if (!s) return 0
  const m = s.match(/^(\d+(?:[.,]\d+)?)(k|tr|m)$/)
  if (m) {
    const num = Number((m[1] || '').replace(',', '.'))
    const mul = m[2] === 'k' ? 1_000 : 1_000_000
    return Number.isFinite(num) ? Math.max(0, Math.round(num * mul)) : 0
  }
  const digits = s.replace(/[.,]/g, '')
  if (!/^\d+$/.test(digits)) return 0
  return Number(digits)
}

/** Số phần trăm hiển thị kiểu Việt: 4 → "4%", 2.5 → "2,5%". */
export const formatPct = (p: number): string => String(Math.round(p * 100) / 100).replace('.', ',') + '%'

/** "2026-12-05" → "05/12/2026". */
export const formatDate = (iso: string): string => (iso && iso.length >= 10 ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : iso)

/** "2026-12" → "Tháng 12/2026". */
export const formatMonth = (ym: string): string => 'Tháng ' + Number(ym.slice(5, 7)) + '/' + ym.slice(0, 4)

/** Bỏ dấu tiếng Việt, chữ thường: để tìm "ca phe" ra "Cà phê". */
export const fold = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase()
