// Các mảnh giao diện dùng chung của module Tài chính: bàn phím số, chọn quỹ, nhập số tiền.
import { useRef, useState } from 'react'
import { useUI } from '../../store/useUI.js'
import Icon from '../../components/Icon.jsx'
import { Button } from '../../components/ui.jsx'
import { formatVnd, parseVnd } from './money.ts'
import { T } from './strings.js'

export const openSheet = (render, opts) => useUI.getState().openSheet(render, opts)

/** Bàn phím số lớn: 1–9, 000, 0, xoá. Giá trị là số nguyên đồng. */
export function Keypad({ value, onChange }) {
  // Hai lần chạm nhanh trước khi màn vẽ lại vẫn cộng dồn: đọc số mới nhất từ ref, không từ props.
  const cur = useRef(value)
  cur.current = value
  const press = k => {
    const s = String(cur.current || '')
    const next = k === 'del' ? Number(s.slice(0, -1)) || 0 : Number((s === '0' ? '' : s) + k)
    if (next > 999_999_999_999) return
    cur.current = next
    onChange(next)
  }
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'del']
  return (
    <div className="fin-keypad">
      {keys.map(k => (
        <button key={k} type="button" className="fin-key" onClick={() => press(k)} aria-label={k === 'del' ? 'Xoá một số' : k}>
          {k === 'del' ? <Icon name="chevronLeft" /> : k}
        </button>
      ))}
    </div>
  )
}

/** Số tiền to ở đầu màn ghi. */
export function AmountDisplay({ value, kind }) {
  return <div className={'fin-amount ' + (kind || '')} aria-live="polite">{formatVnd(value)}</div>
}

/** Chấm màu của kho. */
export const Dot = ({ color }) => <span className="fin-dot" style={{ background: color || 'var(--label-3)' }} aria-hidden="true" />

/**
 * Sheet chọn quỹ: gom theo kho, quỹ hay dùng nổi lên đầu. `exclude` bỏ một quỹ (chuyển quỹ).
 */
export function pickFund({ fin, value, onPick, frequent = [], exclude, title = T.pickFund }) {
  openSheet(close => <FundPicker fin={fin} value={value} frequent={frequent} exclude={exclude} title={title}
    onPick={id => { close(); onPick(id) }} />)
}

function FundRow({ f, fin, value, onPick }) {
  const bal = fin.balances[f.id] || 0
  return (
    <button className="lrow tap" onClick={() => onPick(f.id)}>
      <span className="lrow-m"><span className="lrow-t">{f.name}</span>
        <span className={'lrow-s' + (bal < 0 ? ' fin-neg' : '')}>{T.balance} {formatVnd(bal)}</span></span>
      {f.id === value && <Icon name="check" className="lrow-k" />}
    </button>
  )
}

function FundPicker({ fin, value, frequent, exclude, title, onPick }) {
  const live = fin.funds.filter(f => f.active && f.id !== exclude)
  const top = frequent.map(id => live.find(f => f.id === id)).filter(Boolean).slice(0, 4)
  return <>
    <h3>{title}</h3>
    {top.length > 0 && <section className="sect fin-pick-sect">
      <h2 className="sect-t">{T.frequent}</h2>
      <div className="sect-b">{top.map(f => <FundRow key={f.id} f={f} fin={fin} value={value} onPick={onPick} />)}</div>
    </section>}
    {fin.vaults.map(v => {
      const fs = live.filter(f => f.vault === v.id)
      if (!fs.length) return null
      return <section key={v.id} className="sect fin-pick-sect">
        <h2 className="sect-t"><Dot color={v.color} />{v.name}</h2>
        <div className="sect-b">{fs.map(f => <FundRow key={f.id} f={f} fin={fin} value={value} onPick={onPick} />)}</div>
      </section>
    })}
    <div style={{ height: 8 }} />
  </>
}

/** Sheet nhập một số tiền (sửa dòng phân bổ, đặt dư nợ...). */
export function askAmount({ title, value, hint, onSave, allowZero = true }) {
  openSheet(close => <AmountSheet title={title} value={value} hint={hint} allowZero={allowZero} close={close} onSave={onSave} />)
}

function AmountSheet({ title, value, hint, allowZero, close, onSave }) {
  const [v, setV] = useState(Math.max(0, Math.round(value || 0)))
  return <>
    <h3>{title}</h3>
    <AmountDisplay value={v} />
    {hint && <p className="fin-hint">{hint}</p>}
    <Keypad value={v} onChange={setV} />
    <Button variant="primary" disabled={!allowZero && !v} onClick={() => { close(); onSave(v) }}>{T.save}</Button>
    <div style={{ height: 8 }} />
  </>
}

/** Ô nhập tiền dạng chữ (màn cài đặt): gõ "5000000", "5tr", "50k". */
export function MoneyField({ value, onChange, ...rest }) {
  const [text, setText] = useState(value ? formatVnd(value).replace('đ', '') : '')
  return <input className="field fin-money-field" inputMode="numeric" value={text} {...rest}
    onChange={e => { setText(e.target.value); onChange(parseVnd(e.target.value)) }}
    onBlur={() => setText(value ? formatVnd(value).replace('đ', '') : '')} />
}
