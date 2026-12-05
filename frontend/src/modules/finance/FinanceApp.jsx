// Module Tài chính: các màn dưới /money. App.jsx chỉ gắn một route `/money/*` trỏ vào đây.
import { Routes, Route, Navigate } from 'react-router-dom'
import Overview from './views/Overview.jsx'
import AddTxn from './views/AddTxn.jsx'
import Ledger from './views/Ledger.jsx'
import Settings from './views/Settings.jsx'
import './finance.css'

export default function FinanceApp() {
  return <Routes>
    <Route index element={<Overview />} />
    <Route path="add" element={<AddTxn />} />
    <Route path="ledger" element={<Ledger />} />
    <Route path="settings" element={<Settings />} />
    <Route path="*" element={<Navigate to="/money" replace />} />
  </Routes>
}
