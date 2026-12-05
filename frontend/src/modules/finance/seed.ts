// Dữ liệu khởi tạo: 4 kho, 14 quỹ đúng bảng 4.2 của đặc tả (thu tham chiếu 24.000.000đ/tháng).
// Không nhập các tổng kho ghi tay cũ (bị lệch): tổng kho luôn là tổng các quỹ.
// Các mục này là mặc định, không ghi vào tài liệu cho tới khi người dùng sửa (model.ts).
import type { Fund, Vault } from './model.ts'

export const REF_INCOME = 24_000_000

export const SEED_VAULTS: Record<string, Vault> = {
  'v-sinhhoat': { name: 'Sinh hoạt', color: '#34c759', sort: 1 },
  'v-duphong': { name: 'Dự phòng', color: '#0a84ff', sort: 2 },
  'v-morong': { name: 'Mở rộng', color: '#af52de', sort: 3 },
  'v-kinhdoanh': { name: 'Kinh doanh', color: '#ff9500', sort: 4 },
}

const spend = { kind: 'spend', rollover: 'keep', active: true } as const

export const SEED_FUNDS: Record<string, Fund> = {
  'f-nha': { ...spend, vault: 'v-sinhhoat', name: 'Tiền nhà, điện nước', fill: 'fixed', value: 5_000_000, priority: 1, sort: 1, note: '4,2tr nhà + 800k điện nước dịch vụ' },
  'f-an': { ...spend, vault: 'v-sinhhoat', name: 'Tiền ăn', fill: 'fixed', value: 3_000_000, priority: 2, sort: 2, unitPrice: 50_000, unitLabel: 'bữa', note: '50k/bữa, tức 60 bữa' },
  'f-cafe': { ...spend, vault: 'v-sinhhoat', name: 'Cafe làm việc', fill: 'fixed', value: 750_000, priority: 3, sort: 3, unitPrice: 50_000, unitLabel: 'cafe', note: '50k/ngày, 15 ngày/tháng' },
  'f-xang': { ...spend, vault: 'v-sinhhoat', name: 'Xăng xe', fill: 'fixed', value: 200_000, priority: 4, sort: 4 },
  'f-khac': { ...spend, vault: 'v-sinhhoat', name: 'Khác (công nghệ)', fill: 'fixed', value: 500_000, priority: 5, sort: 5 },
  'f-qua': { ...spend, vault: 'v-sinhhoat', name: 'Quà tặng', fill: 'fixed', value: 500_000, priority: 6, sort: 6 },
  'f-duphong': { kind: 'save', active: true, vault: 'v-duphong', name: 'Dự phòng', fill: 'percent', value: 4, priority: 8, sort: 7, isDefault: true, targetRule: { months: 3, vault: 'v-sinhhoat' }, note: 'Nhận luôn phần tiền chưa phân bổ' },
  'f-dulich': { kind: 'save', active: true, vault: 'v-duphong', name: 'Du lịch', fill: 'percent', value: 2, priority: 9, sort: 8 },
  'f-tuhanh': { ...spend, vault: 'v-morong', name: 'Tu hành', fill: 'percent', value: 4, priority: 10, sort: 9 },
  'f-phongsinh': { ...spend, vault: 'v-morong', name: 'Phóng sinh', fill: 'percent', value: 2, priority: 11, sort: 10 },
  'f-chodi': { ...spend, vault: 'v-morong', name: 'Cho đi', fill: 'percent', value: 2, priority: 12, sort: 11 },
  'f-hoc': { kind: 'save', active: true, vault: 'v-morong', name: 'Học hành, đầu tư công việc', fill: 'percent', value: 6, priority: 13, sort: 12 },
  'f-wegreat': { kind: 'debt', active: true, vault: 'v-kinhdoanh', name: 'WeGreat (trả nợ)', fill: 'fixed', value: 7_000_000, priority: 7, sort: 13 },
  'f-btc': { kind: 'invest', active: true, vault: 'v-kinhdoanh', name: 'Đầu tư Bitcoin', fill: 'percent', value: 8, priority: 14, sort: 14 },
}
