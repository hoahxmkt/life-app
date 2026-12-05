// Màn "Thêm nhanh": bàn phím số lớn, chuyển Thu / Chi / Chuyển.
//   Chi: số tiền → quỹ (mặc định quỹ dùng gần nhất) → ghi chú tuỳ chọn → Lưu. Nút chi nhanh theo đơn giá.
//   Thu: số tiền → bản xem trước phân bổ (sửa tay cho riêng lần này) → Lưu.
//   Chuyển: số tiền, từ quỹ, sang quỹ, lý do.
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Icon from '../../../components/Icon.jsx'
import { Button, Segmented } from '../../../components/ui.jsx'
import { todayISO } from '../../../lib/format.js'
import { useFinance, addTxn } from '../store.js'
import { allocateIncome, filledInMonth, perFund, withManual } from '../allocate.ts'
import { frequentFunds, lastExpenseFund, unitsLeft } from '../balance.ts'
import { monthOf } from '../model.ts'
import { formatVnd, formatPct, shortVnd } from '../money.ts'
import { T, fmt } from '../strings.js'
import { AmountDisplay, Keypad, askAmount, pickFund } from '../parts.jsx'

export default function AddTxn() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const fin = useFinance()
  const today = todayISO()
  const [type, setType] = useState(['income', 'expense', 'transfer'].includes(params.get('type')) ? params.get('type') : 'expense')
  const [amount, setAmount] = useState(0)
  const [d, setD] = useState(today)
  const [note, setNote] = useState('')
  const [units, setUnits] = useState(0)
  const live = fin.funds.filter(f => f.active)
  const isLive = id => !!id && live.some(f => f.id === id)
  const lastFund = lastExpenseFund(fin.txns, fin.funds)
  const [fund, setFund] = useState(() => [params.get('fund'), params.get('from'), params.get('to') ? live.find(f => f.isDefault && f.id !== params.get('to'))?.id : null, lastFund, live.find(f => f.kind === 'spend')?.id].find(isLive) || null)
  const [to, setTo] = useState(() => (isLive(params.get('to')) ? params.get('to') : null))
  const [edits, setEdits] = useState({})
  const frequent = useMemo(() => frequentFunds(fin.txns, today), [fin.txns, today])

  const auto = useMemo(() => allocateIncome(amount, fin.funds, filledInMonth(fin.txns, monthOf(d))), [amount, fin.funds, fin.txns, d])
  const manual = useMemo(() => withManual(auto, fin.funds, edits), [auto, fin.funds, edits])
  const name = id => fin.fundById.get(id)?.name || '?'

  const f = fund ? fin.fundById.get(fund) : null
  const transferFrom = type === 'transfer' ? fund : null
  const sameFund = type === 'transfer' && transferFrom && to && transferFrom === to
  const canSave = amount > 0 && (
    type === 'expense' ? !!fund
      : type === 'transfer' ? !!transferFrom && !!to && !sameFund
        : manual.ok && manual.lines.length > 0)

  const done = () => nav('/money', { replace: true })
  const save = () => {
    if (!canSave) return
    if (type === 'expense') addTxn({ type, amount, fund, d, note: note.trim(), ...(units ? { units } : {}) }, { message: fmt('{0} · {1}', formatVnd(amount), name(fund)) })
    else if (type === 'transfer') addTxn({ type, amount, fund: transferFrom, to, d, note: note.trim() }, { message: fmt('{0} → {1}', name(transferFrom), name(to)) })
    else addTxn({ type, amount, d, note: note.trim(), alloc: manual.lines }, { message: fmt('Đã ghi thu {0}', formatVnd(amount)) })
    done()
  }

  const switchType = t => { setType(t); setUnits(0); setEdits({}) }
  const typeOpts = [{ value: 'expense', label: T.expense }, { value: 'income', label: T.income }, { value: 'transfer', label: T.transfer }]

  return <div className="fin fin-add">
    <div className="hdr"><button className="iconbtn" data-back="/money" onClick={() => nav('/money')} aria-label={T.back}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12 }}><h1>{type === 'income' ? 'Ghi thu' : type === 'transfer' ? 'Chuyển quỹ' : 'Ghi chi'}</h1></div></div>

    <Segmented options={typeOpts} value={type} onChange={switchType} />

    <AmountDisplay value={amount} kind={type} />

    {type === 'expense' && f?.unitPrice ? <div className="chips wrap fin-unit-chips">
      {[1, 2, 3].map(n => <button key={n} type="button" className={'chip' + (units === n ? ' on' : '')}
        onClick={() => { setUnits(n); setAmount(n * f.unitPrice) }}>+{n} {f.unitLabel} · {shortVnd(n * f.unitPrice)}</button>)}
      <span className="fin-unit-left">{T.left} {unitsLeft(fin.balances[f.id] || 0, f.unitPrice)} {f.unitLabel}</span>
    </div> : null}

    <Keypad value={amount} onChange={v => { setAmount(v); setUnits(0) }} />

    {type === 'expense' && <FundButton label={T.fund} fin={fin} id={fund} onClick={() => pickFund({ fin, value: fund, frequent, onPick: id => { setFund(id); setUnits(0) } })} />}

    {type === 'transfer' && <>
      <FundButton label={T.from} fin={fin} id={transferFrom} onClick={() => pickFund({ fin, value: transferFrom, frequent, exclude: to, title: T.from, onPick: setFund })} />
      <FundButton label={T.to} fin={fin} id={to} onClick={() => pickFund({ fin, value: to, frequent, exclude: transferFrom, title: T.to, onPick: setTo })} />
      {sameFund && <p className="fin-hint fin-neg">{T.sameFund}</p>}
    </>}

    {type === 'income' && amount > 0 && <Preview fin={fin} auto={auto} manual={manual} edits={edits} setEdits={setEdits} name={name} />}

    <div className="fin-row2">
      <input className="field" value={note} onChange={e => setNote(e.target.value)} maxLength={200}
        placeholder={type === 'transfer' ? T.reasonPh : T.notePh} aria-label={T.note} />
      <input className="field datef fin-date" type="date" value={d} max="2100-12-31" onChange={e => setD(e.target.value || today)} aria-label={T.date} />
    </div>

    <Button variant="primary" className="fin-save" disabled={!canSave} onClick={save}>{T.save}</Button>
  </div>
}

function FundButton({ label, fin, id, onClick }) {
  const f = id ? fin.fundById.get(id) : null
  const bal = f ? fin.balances[f.id] || 0 : 0
  return <button type="button" className="lrow tap fin-fundbtn" onClick={onClick}>
    <span className="lrow-m"><span className="lrow-s">{label}</span>
      <span className="lrow-t">{f ? f.name : T.pickFund}</span></span>
    {f && <span className={'lrow-v' + (bal < 0 ? ' fin-neg' : '')}>{formatVnd(bal)}</span>}
    <Icon name="chevronRight" className="lrow-c" />
  </button>
}

/** Bản xem trước phân bổ một khoản thu; chạm một quỹ để sửa số cho riêng lần này. */
function Preview({ fin, auto, manual, edits, setEdits, name }) {
  const got = perFund(manual.lines)
  const shortBy = new Map(auto.shortfalls.map(s => [s.fund, s]))
  const live = fin.funds.filter(f => f.active).sort((a, b) => a.priority - b.priority || a.sort - b.sort)
  const rule = f => (f.fill === 'fixed' ? formatVnd(f.value) + T.perMonth : formatPct(f.value))
  const edit = f => askAmount({
    title: f.name, value: got[f.id] || 0,
    hint: T.fill + ': ' + rule(f),
    onSave: v => setEdits(e => ({ ...e, [f.id]: v })),
  })
  return <section className="sect fin-preview" aria-labelledby="fin-prev-t">
    <h2 className="sect-t" id="fin-prev-t">{T.preview}</h2>
    {auto.shortfalls.length > 0 && <div className="fin-short" role="status">
      <b>{T.shortTitle}</b>
      {auto.shortfalls.map(s => <div key={s.fund}>{fmt(T.shortLine, name(s.fund), formatVnd(s.short))}</div>)}
    </div>}
    {!manual.ok && <div className="fin-short" role="alert">{manual.over > 0 ? fmt(T.over, formatVnd(manual.over)) : T.noFunds}</div>}
    <div className="sect-b">
      {live.map(f => {
        const isDef = f.id === auto.defaultFund
        const v = got[f.id] || 0
        const s = shortBy.get(f.id)
        const sub = isDef ? rule(f) + ' + ' + T.restTo
          : s && !(f.id in edits) ? rule(f) + ' · thiếu ' + formatVnd(s.short)
            : f.fill === 'fixed' && !v && !(f.id in edits) ? T.alreadyFull
              : rule(f) + (f.id in edits ? ' · sửa tay' : '')
        return <button key={f.id} type="button" className={'lrow' + (isDef ? '' : ' tap')} disabled={isDef} onClick={isDef ? undefined : () => edit(f)}>
          <span className="lrow-m"><span className="lrow-t">{f.name}</span><span className={'lrow-s' + (s && !(f.id in edits) ? ' fin-warn' : '')}>{sub}</span></span>
          <span className={'lrow-v' + (v ? '' : ' dim')}>{formatVnd(v)}</span>
        </button>
      })}
    </div>
    <p className="sect-f">{T.previewHint} Tổng {formatVnd(manual.lines.reduce((s, l) => s + l.amount, 0))} / {formatVnd(auto.total)}.</p>
  </section>
}
