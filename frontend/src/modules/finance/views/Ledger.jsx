// Sổ giao dịch: lọc theo kho, quỹ, tháng; tìm theo ghi chú; chạm một dòng để sửa hoặc xoá (có hoàn tác).
// Bảng dựng bằng TanStack Table (chỉ phần lõi: hàng, ô); lọc và sắp xếp là hàm thuần ledger.ts có
// test. Hiện từng trang 100 dòng ("Xem thêm"), đủ nhẹ cho cả năm giao dịch mà không cần ảo hoá.
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table'
import Icon from '../../../components/Icon.jsx'
import { Button, MenuButton, SearchField } from '../../../components/ui.jsx'
import { todayISO } from '../../../lib/format.js'
import FinIcon from '../FinIcon.jsx'
import { useFinance, editTxn, removeTxn } from '../store.js'
import { deltaIn, filterLedger, monthsOf, scopeOf } from '../ledger.ts'
import { allocateIncome, filledInMonth, perFund } from '../allocate.ts'
import { monthOf } from '../model.ts'
import { formatVnd, formatDate, formatMonth } from '../money.ts'
import { T } from '../strings.js'
import { AmountDisplay, Keypad, openSheet, pickFund } from '../parts.jsx'

const PAGE = 100
const features = tableFeatures({})
const helper = createColumnHelper()
const ICON = { income: 'plus', expense: 'minus' }

export default function Ledger() {
  const nav = useNavigate()
  const fin = useFinance()
  const today = todayISO()
  // Bộ lọc lúc mở lấy từ đường dẫn (?fund=, ?vault=, từ màn quỹ), sau đó là state của màn: App.jsx
  // giữ location riêng cho hiệu ứng chuyển trang nên đổi query không làm màn vẽ lại.
  const [params] = useSearchParams()
  const [filter, setF] = useState(() => ({
    month: params.get('month') ?? (params.get('fund') || params.get('vault') ? '' : monthOf(today)),
    vault: params.get('vault') || '',
    fund: params.get('fund') || '',
    q: '',
  }))
  const [shown, setShown] = useState(PAGE)
  const setFilter = patch => { setF(f => ({ ...f, ...patch })); setShown(PAGE) }

  const rows = useMemo(() => filterLedger(fin.txns, filter, fin.funds), [fin.txns, fin.funds, filter.month, filter.vault, filter.fund, filter.q]) // eslint-disable-line react-hooks/exhaustive-deps
  const scope = scopeOf(filter, fin.funds)
  const net = rows.reduce((s, t) => s + deltaIn(t, scope), 0)
  const name = id => fin.fundById.get(id)?.name || '?'

  const columns = useMemo(() => helper.columns([
    helper.accessor('d', { id: 'date' }),
    helper.display({ id: 'what' }),
    helper.accessor('amount', { id: 'amount' }),
  ]), [])
  const data = useMemo(() => rows.slice(0, shown), [rows, shown])
  const table = useTable({ features, columns, data, getRowId: r => r.id })

  const months = monthsOf(fin.txns, today)
  const monthOpts = [{ value: '', label: T.allMonths }, ...months.map(m => ({ value: m, label: formatMonth(m) }))]
  const vaultOpts = [{ value: '', label: T.allVaults }, ...fin.vaults.map(v => ({ value: v.id, label: v.name }))]
  const fundOpts = [{ value: '', label: T.allFunds }, ...fin.funds.filter(f => !filter.vault || f.vault === filter.vault).map(f => ({ value: f.id, label: f.name }))]

  let lastDay = null
  return <div className="fin fin-ledger">
    <div className="hdr"><button className="iconbtn" data-back="/money" onClick={() => nav('/money')} aria-label={T.back}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12, minWidth: 0 }}><h1>{T.ledger}</h1>
        <div className="sub">{rows.length} giao dịch · {formatVnd(net, { sign: true })}</div></div></div>

    <div className="fin-filters">
      <MenuButton title="Tháng" value={filter.month} options={monthOpts} onChange={v => setFilter({ month: v })} />
      <MenuButton title={T.vault} value={filter.vault} options={vaultOpts} onChange={v => setFilter({ vault: v, fund: '' })} />
      <MenuButton title={T.fund} value={filter.fund} options={fundOpts} onChange={v => setFilter({ fund: v })} />
    </div>
    <SearchField value={filter.q} onChange={e => setFilter({ q: e.target.value })} onClear={() => setFilter({ q: '' })} placeholder={T.search} aria-label={T.search} />

    {!rows.length && <div className="empty"><div className="ico"><FinIcon name="receipt" /></div>{T.noTxns}</div>}

    <div className="fin-table" role="list">
      {table.getRowModel().rows.map(row => {
        const t = row.original
        const head = t.d !== lastDay ? <div className="fin-day" role="presentation">{formatDate(t.d)}</div> : null
        lastDay = t.d
        const delta = deltaIn(t, scope)
        const title = t.type === 'income' ? 'Thu' + (t.note ? ': ' + t.note : '')
          : t.type === 'transfer' ? name(t.fund) + ' → ' + name(t.to) : name(t.fund)
        const sub = t.type === 'income' ? (scope ? 'Khoản thu ' + formatVnd(t.amount) : new Set((t.alloc || []).map(l => l.fund)).size + ' quỹ')
          : t.note || ''
        return <div key={row.id}>
          {head}
          <button className="fin-txn" role="listitem" onClick={() => openTxn(t, fin)}>
            {row.getAllCells().map(cell => {
              if (cell.column.id === 'date') return <span key={cell.id} className={'fin-txn-i ' + t.type}>
                {t.type === 'transfer' ? <FinIcon name="arrowsLR" /> : <Icon name={ICON[t.type]} />}</span>
              if (cell.column.id === 'what') return <span key={cell.id} className="fin-txn-m">
                <span className="fin-txn-t">{title}</span>{sub && <span className="fin-txn-s">{sub}</span>}</span>
              return <span key={cell.id} className={'fin-txn-v ' + (delta > 0 ? 'pos' : delta < 0 ? 'fin-neg' : 'dim')}>
                {delta ? formatVnd(delta, { sign: true }) : formatVnd(t.amount)}</span>
            })}
          </button>
        </div>
      })}
    </div>
    {rows.length > shown && <Button onClick={() => setShown(s => s + PAGE)}>{T.more} ({rows.length - shown})</Button>}
  </div>
}

function openTxn(t, fin) {
  openSheet(close => <TxnSheet t={t} fin={fin} close={close} />)
}

/** Sửa một giao dịch: số tiền, quỹ, ngày, ghi chú. Thu đổi số tiền thì phân bổ lại theo cấu hình hiện tại. */
function TxnSheet({ t, fin, close }) {
  const [amount, setAmount] = useState(t.amount)
  const [fund, setFund] = useState(t.fund || null)
  const [to, setTo] = useState(t.to || null)
  const [d, setD] = useState(t.d)
  const [note, setNote] = useState(t.note || '')
  const name = id => fin.fundById.get(id)?.name || '?'
  const realloc = t.type === 'income' && (amount !== t.amount || monthOf(d) !== monthOf(t.d))
  const alloc = realloc ? allocateIncome(amount, fin.funds, filledInMonth(fin.txns, monthOf(d), t.id)).lines : t.alloc || []
  const save = () => {
    const next = { amount, d, note: note.trim() }
    if (t.type === 'expense') next.fund = fund
    if (t.type === 'transfer') { next.fund = fund; next.to = to }
    if (t.type === 'income') next.alloc = alloc
    if (amount !== t.amount && t.units) next.units = null
    close()
    editTxn(t.id, next)
  }
  const ok = amount > 0 && (t.type !== 'transfer' || (fund && to && fund !== to))
  return <>
    <h3>{T.editTxn}</h3>
    <AmountDisplay value={amount} kind={t.type} />
    <Keypad value={amount} onChange={setAmount} />
    {t.type !== 'income' && <button type="button" className="lrow tap fin-fundbtn" onClick={() => pickFund({ fin, value: fund, exclude: t.type === 'transfer' ? to : undefined, onPick: setFund })}>
      <span className="lrow-m"><span className="lrow-s">{t.type === 'transfer' ? T.from : T.fund}</span><span className="lrow-t">{name(fund)}</span></span>
      <Icon name="chevronRight" className="lrow-c" /></button>}
    {t.type === 'transfer' && <button type="button" className="lrow tap fin-fundbtn" onClick={() => pickFund({ fin, value: to, exclude: fund, onPick: setTo })}>
      <span className="lrow-m"><span className="lrow-s">{T.to}</span><span className="lrow-t">{name(to)}</span></span>
      <Icon name="chevronRight" className="lrow-c" /></button>}
    {t.type === 'income' && <div className="fin-alloc">
      <div className="fin-alloc-h">{T.allocLines}{realloc ? ' (mới)' : ''}</div>
      {Object.entries(perFund(alloc)).map(([id, v]) => <div key={id} className="fin-alloc-r"><span>{name(id)}</span><b>{formatVnd(v)}</b></div>)}
      <p className="fin-hint">{T.reallocate}</p>
    </div>}
    <div className="fin-row2">
      <input className="field" value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder={T.notePh} aria-label={T.note} />
      <input className="field datef fin-date" type="date" value={d} onChange={e => setD(e.target.value || t.d)} aria-label={T.date} />
    </div>
    <Button variant="primary" disabled={!ok} onClick={save}>{T.save}</Button>
    <div style={{ height: 8 }} />
    <Button variant="danger" icon="trash" onClick={() => { close(); removeTxn(t.id) }}>{T.deleteTxn}</Button>
    <div style={{ height: 8 }} />
  </>
}
